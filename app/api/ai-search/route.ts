import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type RentalFilters = {
  city: string;
  area: string;
  minRent: number | null;
  maxRent: number | null;
  bedrooms: number | null;
  propertyType: string;
  facilities: string[];
  keywords: string[];
};

const emptyFilters: RentalFilters = {
  city: "",
  area: "",
  minRent: null,
  maxRent: null,
  bedrooms: null,
  propertyType: "",
  facilities: [],
  keywords: [],
};

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const idToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!idToken) {
      return NextResponse.json({ error: "Please sign in to use AI search." }, { status: 401 });
    }

    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) {
      return NextResponse.json({ error: "Firebase project configuration is missing on the server." }, { status: 500 });
    }

    // Verify the Firebase ID token with Google's token-info endpoint before using paid AI resources.
    const firebaseApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!firebaseApiKey) {
      return NextResponse.json({ error: "Firebase API key is missing from the server environment." }, { status: 500 });
    }

    // Validate Firebase Authentication ID tokens with Firebase Auth's account lookup API.
    // Google's OAuth tokeninfo endpoint is not the correct verifier for Firebase ID tokens.
    const tokenResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
      }
    );
    if (!tokenResponse.ok) {
      return NextResponse.json({ error: "Your Firebase session could not be verified. Please sign in again." }, { status: 401 });
    }
    const tokenInfo = await tokenResponse.json();
    const authenticatedUser = tokenInfo.users?.[0];
    if (!authenticatedUser?.localId || authenticatedUser.disabled === true) {
      return NextResponse.json({ error: "This account is invalid or disabled. Please sign in again." }, { status: 401 });
    }

    const body = await request.json();
    const query = typeof body.query === "string" ? body.query.trim().slice(0, 600) : "";
    if (!query) {
      return NextResponse.json({ error: "Please describe the home you are looking for." }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "AI search is not configured yet. Add GEMINI_API_KEY to your server environment." }, { status: 503 });
    }

    const prompt = `Extract rental search filters from this tenant request. The market is Karachi, Pakistan and currency is PKR. Do not invent values. If a field is not clearly stated, return an empty string, null, or empty array. Convert rent shorthand such as 1 lakh to 100000 and 85k to 85000. Normalize propertyType to exactly Apartment, House, Portion, or empty string. Return JSON only matching this shape: {"city":string,"area":string,"minRent":number|null,"maxRent":number|null,"bedrooms":number|null,"propertyType":string,"facilities":string[],"keywords":string[]}. Facilities should contain only explicitly requested amenities such as gas, water, parking, lift, or backup power. Keep area names as spoken. Tenant request: ${query}`;

    const aiResponse = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
        }),
        cache: "no-store",
      }
    );

    if (!aiResponse.ok) {
      const detail = await aiResponse.text();
      console.error("Gemini API error:", detail.slice(0, 500));
      return NextResponse.json({ error: "Gemini could not process the request. Please try again." }, { status: 502 });
    }

    const aiData = await aiResponse.json();
    const raw = aiData.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || "").join("");
    if (!raw) {
      return NextResponse.json({ error: "AI returned an empty response. Please try a simpler search." }, { status: 502 });
    }

    const parsed = JSON.parse(raw);
    const filters: RentalFilters = {
      city: typeof parsed.city === "string" ? parsed.city.slice(0, 80) : emptyFilters.city,
      area: typeof parsed.area === "string" ? parsed.area.slice(0, 100) : emptyFilters.area,
      minRent: Number.isFinite(parsed.minRent) && parsed.minRent >= 0 ? Math.min(parsed.minRent, 100000000) : null,
      maxRent: Number.isFinite(parsed.maxRent) && parsed.maxRent > 0 ? Math.min(parsed.maxRent, 100000000) : null,
      bedrooms: Number.isInteger(parsed.bedrooms) && parsed.bedrooms > 0 ? Math.min(parsed.bedrooms, 20) : null,
      propertyType: ["Apartment", "House", "Portion"].includes(parsed.propertyType) ? parsed.propertyType : "",
      facilities: Array.isArray(parsed.facilities) ? parsed.facilities.filter((x: unknown) => typeof x === "string").slice(0, 12) : [],
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.filter((x: unknown) => typeof x === "string").slice(0, 8) : [],
    };

    return NextResponse.json({ filters });
  } catch (error) {
    console.error("AI rental search error:", error);
    return NextResponse.json({ error: "Something went wrong while processing your search." }, { status: 500 });
  }
}
