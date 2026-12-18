import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!idToken) return NextResponse.json({ error: "Please sign in to screen this listing." }, { status: 401 });

    const firebaseApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!firebaseApiKey) return NextResponse.json({ error: "Firebase API key is missing from the server environment." }, { status: 500 });
    const tokenResponse = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }), cache: "no-store"
    });
    if (!tokenResponse.ok) return NextResponse.json({ error: "Your Firebase session could not be verified. Please sign in again." }, { status: 401 });
    const tokenInfo = await tokenResponse.json();
    if (!tokenInfo.users?.[0]?.localId || tokenInfo.users[0].disabled === true) {
      return NextResponse.json({ error: "This account is invalid or disabled." }, { status: 401 });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Add GROQ_API_KEY to your server environment." }, { status: 503 });
    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
    const area = typeof body.area === "string" ? body.area.trim().slice(0, 100) : "";
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 1200) : "";
    const type = ["Apartment", "House", "Portion"].includes(body.type) ? body.type : "Property";
    const rent = Number(body.rent), beds = Number(body.beds), baths = Number(body.baths), size = Number(body.size);
    const facilities = Array.isArray(body.facilities) ? body.facilities.filter((x: unknown) => typeof x === "string").slice(0, 15) : [];
    if (!area || !Number.isFinite(rent) || rent <= 0) return NextResponse.json({ error: "Area and a valid rent are required for screening." }, { status: 400 });

    const facts = [
      "Title: " + title, "Area: " + area, "Property type: " + type,
      "Monthly rent PKR: " + rent, "Bedrooms: " + beds, "Bathrooms: " + baths,
      "Size square yards: " + size, "Facilities entered by landlord: " + facilities.join(", "),
      "Description: " + description
    ].join("\n");

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        messages: [
          { role: "system", content: "You are a cautious quality-control assistant for a rental property marketplace. Identify only clear internal contradictions or suspicious inconsistencies in the supplied listing data, such as description claiming an amenity is absent while the facilities field says it is present, or major contradictions between title and structured details. Do not infer fraud, criminal intent, ownership, location truth, market price fairness, or image authenticity. Missing information is not suspicious. Be conservative. Return a risk level low, medium, or high. Use medium only for a concrete inconsistency and high only for multiple serious direct contradictions. Return a short explanation and up to 3 factual flags. If there is no clear inconsistency, return low with no flags." },
          { role: "user", content: "Review this listing for internal consistency only:\n" + facts }
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "listing_quality_screen",
            strict: true,
            schema: {
              type: "object",
              properties: {
                riskLevel: { type: "string", enum: ["low", "medium", "high"] },
                summary: { type: "string" },
                flags: { type: "array", items: { type: "string" } }
              },
              required: ["riskLevel", "summary", "flags"],
              additionalProperties: false
            }
          }
        },
        reasoning_format: "hidden",
        temperature: 0.1,
        max_completion_tokens: 800
      }),
      cache: "no-store"
    });
    if (!response.ok) {
      const detail = await response.text();
      let message = "Groq screening failed";
      try { const parsed = JSON.parse(detail); message = parsed?.error?.message || message; } catch {}
      console.error("Groq listing screening error:", response.status, detail.slice(0, 1000));
      return NextResponse.json({ error: "Groq screening error (" + response.status + "): " + String(message).slice(0, 300) }, { status: 502 });
    }
    const data = await response.json();
    const raw = data.choices?.[0]?.message?.content;
    if (typeof raw !== "string" || !raw) return NextResponse.json({ error: "AI returned an empty screening result." }, { status: 502 });
    const parsed = JSON.parse(raw);
    const riskLevel = ["low", "medium", "high"].includes(parsed.riskLevel) ? parsed.riskLevel : "low";
    const flags = Array.isArray(parsed.flags) ? parsed.flags.filter((x: unknown) => typeof x === "string").slice(0, 3).map((x: string) => x.slice(0, 220)) : [];
    return NextResponse.json({
      riskLevel: flags.length ? riskLevel : "low",
      summary: typeof parsed.summary === "string" ? parsed.summary.slice(0, 300) : "No clear internal inconsistency detected.",
      flags
    });
  } catch (error) {
    console.error("Listing screening error:", error);
    return NextResponse.json({ error: "Something went wrong during listing screening." }, { status: 500 });
  }
}
