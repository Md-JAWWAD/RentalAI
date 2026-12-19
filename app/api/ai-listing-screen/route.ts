import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "../../../lib/firebase-admin";
import { readJsonObject, verifyRequestUser } from "../../../lib/api-security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const authenticatedUser = await verifyRequestUser(request);
    if (!authenticatedUser) return NextResponse.json({ error: "Your session could not be verified. Please sign in again." }, { status: 401 });

    const userSnap = await getAdminDb().collection("users").doc(authenticatedUser.uid).get();
    const role = userSnap.data()?.role;
    if (!userSnap.exists || (role !== "landlord" && role !== "admin")) {
      return NextResponse.json({ error: "Only landlord accounts can screen a listing." }, { status: 403 });
    }

    const body = await readJsonObject(request, 8 * 1024);
    if (!body) return NextResponse.json({ error: "The request body is invalid or too large." }, { status: 400 });

    const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
    const area = typeof body.area === "string" ? body.area.trim().slice(0, 100) : "";
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 1200) : "";
    const requestedType = typeof body.type === "string" ? body.type : "";
    const type = ["Apartment", "House", "Portion"].includes(requestedType) ? requestedType : "Property";
    const rent = Number(body.rent), beds = Number(body.beds), baths = Number(body.baths), size = Number(body.size);
    const facilities = Array.isArray(body.facilities) ? body.facilities.filter((x: unknown) => typeof x === "string").map((x: string) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 15) : [];

    if (!area || !Number.isFinite(rent) || rent <= 0 || rent > 100000000 || (Number.isFinite(beds) && (beds < 0 || beds > 30)) || (Number.isFinite(baths) && (baths < 0 || baths > 30)) || (Number.isFinite(size) && (size < 0 || size > 100000))) {
      return NextResponse.json({ error: "Area and a valid rent are required for screening." }, { status: 400 });
    }

    // Deterministic completeness checks are kept separate from fraud/risk indicators.
    const qualityIssues: string[] = [];
    if (title.length < 8) qualityIssues.push("Add a more descriptive property title.");
    if (description.length < 40) qualityIssues.push("Add a fuller description (at least 40 characters) covering the property's condition and layout.");
    if (!Number.isFinite(beds) || beds < 1) qualityIssues.push("Enter a valid bedroom count.");
    if (!Number.isFinite(baths) || baths < 1) qualityIssues.push("Enter a valid bathroom count.");
    if (!Number.isFinite(size) || size <= 0) qualityIssues.push("Enter the property's size in square yards.");
    if (facilities.length === 0) qualityIssues.push("Add available facilities, or explicitly state that none are included.");
    const qualityScore = Math.max(0, 100 - qualityIssues.length * 15);

    const facts = [
      "Title: " + title, "Area: " + area, "Property type: " + type,
      "Monthly rent PKR: " + rent, "Bedrooms: " + beds, "Bathrooms: " + baths,
      "Size square yards: " + size, "Facilities entered by landlord: " + facilities.join(", "),
      "Description: " + description
    ].join("\n");

    let riskLevel: "low" | "medium" | "high" = "low";
    let summary = "No clear internal inconsistency detected from the information supplied.";
    let flags: string[] = [];
    const apiKey = process.env.GROQ_API_KEY;
    if (apiKey) {
      try {
        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            messages: [
              { role: "system", content: "You are a cautious quality-control assistant for a rental property marketplace. Identify only clear internal contradictions in the supplied listing data, such as description claiming an amenity is absent while the facilities field says it is present, or major contradictions between title and structured details. Do not infer fraud, criminal intent, ownership, location truth, market price fairness, or image authenticity. Missing information is not suspicious. Be conservative. Return risk level low, medium, or high. Use medium only for a concrete inconsistency and high only for multiple serious direct contradictions. Return a short explanation and up to 3 factual flags. If there is no clear inconsistency, return low with no flags." },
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
        riskLevel = ["low", "medium", "high"].includes(parsed.riskLevel) ? parsed.riskLevel : "low";
        flags = Array.isArray(parsed.flags) ? parsed.flags.filter((x: unknown) => typeof x === "string").slice(0, 3).map((x: string) => x.slice(0, 220)) : [];
        summary = typeof parsed.summary === "string" ? parsed.summary.slice(0, 300) : summary;
        if (!flags.length) riskLevel = "low";
      } catch (error) {
        console.error("AI listing consistency review unavailable:", error);
        // Quality checks remain available even if the optional AI review fails.
        summary = "Automated completeness checks completed; AI consistency review was unavailable.";
      }
    } else {
      summary = "Automated completeness checks completed. Add GROQ_API_KEY to enable AI consistency review.";
    }

    return NextResponse.json({ riskLevel, summary, flags, qualityScore, qualityIssues });
  } catch (error) {
    console.error("Listing screening error:", error);
    return NextResponse.json({ error: "Something went wrong during listing screening." }, { status: 500 });
  }
}
