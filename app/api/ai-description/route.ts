import { NextRequest, NextResponse } from "next/server";
import { readJsonObject, verifyRequestUser } from "../../../lib/api-security";
import { getAdminDb } from "../../../lib/firebase-admin";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const authenticatedUser = await verifyRequestUser(request);
    if (!authenticatedUser) {
      return NextResponse.json({ error: "Your session could not be verified. Please sign in again." }, { status: 401 });
    }

    const userSnapshot = await getAdminDb().collection("users").doc(authenticatedUser.uid).get();
    const role = userSnapshot.data()?.role;
    if (!userSnapshot.exists || (role !== "landlord" && role !== "admin")) {
      return NextResponse.json({ error: "Only landlord accounts can use the listing assistant." }, { status: 403 });
    }

    const body = await readJsonObject(request, 8 * 1024);
    if (!body) {
      return NextResponse.json({ error: "The request body is invalid or too large." }, { status: 400 });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Add GROQ_API_KEY to your server environment." }, { status: 503 });
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
    const area = typeof body.area === "string" ? body.area.trim().slice(0, 100) : "";
    const rent = Number(body.rent);
    const beds = Number(body.beds);
    const baths = Number(body.baths);
    const size = Number(body.size);
    const requestedType = typeof body.type === "string" ? body.type : "";
    const type = ["Apartment", "House", "Portion"].includes(requestedType) ? requestedType : "Property";
    const facilities = Array.isArray(body.facilities) ? body.facilities.filter((x: unknown) => typeof x === "string").map((x: string) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 12) : [];
    const facts = [
      title ? "Existing title: " + title : "",
      area ? "Area: " + area : "",
      Number.isFinite(rent) && rent > 0 ? "Monthly rent: PKR " + rent : "",
      Number.isInteger(beds) && beds > 0 ? "Bedrooms: " + beds : "",
      Number.isInteger(baths) && baths > 0 ? "Bathrooms: " + baths : "",
      Number.isFinite(size) && size > 0 ? "Size: " + size + " square yards" : "",
      "Property type: " + type,
      facilities.length ? "Confirmed facilities: " + facilities.join(", ") : ""
    ].filter(Boolean);
    if (!area || !Number.isFinite(rent) || rent <= 0 || rent > 100000000 || (Number.isFinite(beds) && (beds < 0 || beds > 30)) || (Number.isFinite(baths) && (baths < 0 || baths > 30)) || (Number.isFinite(size) && (size < 0 || size > 100000))) {
      return NextResponse.json({ error: "Enter at least the property area and a valid monthly rent first." }, { status: 400 });
    }

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        messages: [
          { role: "system", content: "You are a rental listing copywriter. Use only the property facts supplied by the landlord. Never invent or assume amenities, nearby places, security, renovation, ownership, verification, condition, views or other features. Omit facts that were not supplied. Write a clear title and a concise description of about 60 to 90 words. The API enforces the exact JSON response format, so provide only the requested title and description values." },
          { role: "user", content: "Create a concise professional listing title and 90-140 word property description using only these facts:\n" + facts.join("\n") }
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "rental_listing_copy",
            strict: true,
            schema: {
              type: "object",
              properties: {
                title: { type: "string" },
                description: { type: "string" }
              },
              required: ["title", "description"],
              additionalProperties: false
            }
          }
        },
        reasoning_format: "hidden",
        temperature: 0.3,
        max_completion_tokens: 1200
      }),
      cache: "no-store"
    });
    if (!response.ok) {
      const detail = await response.text();
      let providerMessage = "Unknown Groq API error";
      try {
        const parsedError = JSON.parse(detail);
        providerMessage = parsedError?.error?.message || parsedError?.message || providerMessage;
      } catch {}
      console.error("Groq listing description error:", response.status, detail.slice(0, 1000));
      return NextResponse.json({
        error: "Groq API error (" + response.status + "): " + String(providerMessage).slice(0, 350)
      }, { status: 502 });
    }
    const data = await response.json();
    const raw = data.choices?.[0]?.message?.content;
    if (typeof raw !== "string" || !raw) {
      console.error("Groq listing response contained no message content:", JSON.stringify(data).slice(0, 1000));
      return NextResponse.json({ error: "Groq returned an empty response. Check the server terminal for details." }, { status: 502 });
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.error("Groq listing response was not valid JSON:", raw.slice(0, 1000));
      return NextResponse.json({ error: "Groq returned an invalid listing format. Please try again." }, { status: 502 });
    }
    const generatedTitle = typeof parsed.title === "string" ? parsed.title.trim().slice(0, 120) : "";
    const generatedDescription = typeof parsed.description === "string" ? parsed.description.trim().slice(0, 1200) : "";
    if (!generatedTitle || !generatedDescription) return NextResponse.json({ error: "AI did not return a complete listing." }, { status: 502 });
    return NextResponse.json({ title: generatedTitle, description: generatedDescription });
  } catch (error) {
    console.error("AI listing assistant error:", error);
    return NextResponse.json({ error: "Something went wrong while generating the listing." }, { status: 500 });
  }
}
