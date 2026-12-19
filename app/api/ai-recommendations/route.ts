import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "../../../../lib/firebase-admin";

export const runtime = "nodejs";

type Candidate = {
  id: string;
  title: string;
  area: string;
  city: string;
  rent: number;
  beds: number;
  baths: number;
  size: number;
  type: string;
  facilities: string[];
  verified: boolean;
  ownerRating: number;
  score: number;
  reasons: string[];
};

const norm = (value: unknown) => String(value || "").trim().toLowerCase();

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!idToken) return NextResponse.json({ error: "Please sign in to get recommendations." }, { status: 401 });

    let uid = "";
    try {
      const decoded = await getAdminAuth().verifyIdToken(idToken);
      uid = decoded.uid;
    } catch {
      return NextResponse.json({ error: "Your session could not be verified. Please sign in again." }, { status: 401 });
    }

    const db = getAdminDb();
    const userSnap = await db.collection("users").doc(uid).get();
    if (!userSnap.exists || userSnap.data()?.role !== "tenant") {
      return NextResponse.json({ error: "Personalized recommendations are available to tenant accounts." }, { status: 403 });
    }

    const userData = userSnap.data() || {};
    const [requirementsSnap, propertiesSnap] = await Promise.all([
      db.collection("requirements").where("tenantId", "==", uid).get(),
      db.collection("properties").get()
    ]);

    const requirements = requirementsSnap.docs.map(doc => doc.data());
    const savedIds = Array.isArray(userData.savedPropertyIds) ? userData.savedPropertyIds.map((id: unknown) => String(id)) : [];
    const allProperties = propertiesSnap.docs.map(doc => ({ id: doc.id, ...(doc.data() || {}) })) as any[];
    const savedProperties = allProperties.filter(p => savedIds.includes(String(p.id)));

    if (!requirements.length && !savedProperties.length) {
      return NextResponse.json({
        recommendations: [],
        message: "Save at least one rental requirement or property first. RentalAI will use those preferences to personalize your recommendations."
      });
    }

    const candidates: Candidate[] = allProperties
      .filter(p => p.available !== false && String(p.ownerId || "") !== uid && !savedIds.includes(String(p.id)))
      .map((p: any) => {
        let score = 0;
        const reasons: string[] = [];
        const facilities = Array.isArray(p.facilities) ? p.facilities.map(String) : [];
        const rent = Number(p.rent) || 0;
        const beds = Number(p.beds) || 0;
        const baths = Number(p.baths) || 0;
        const size = Number(p.size) || 0;

        if (requirements.length) {
          const requirementScores = requirements.map((r: any) => {
            let points = 0;
            const why: string[] = [];
            const maxRent = Number(r.maxRent) || 0;
            const minRent = Number(r.minRent) || 0;
            if ((!maxRent || rent <= maxRent) && (!minRent || rent >= minRent)) { points += 30; why.push("within the saved rent budget"); }
            if (r.area && (norm(p.area).includes(norm(r.area)) || norm(r.area).includes(norm(p.area)))) { points += 25; why.push("matches the preferred area"); }
            else if (r.city && norm(p.city) === norm(r.city)) { points += 15; why.push("matches the preferred city"); }
            const wantedBeds = Number(r.bedrooms) || 0;
            if (wantedBeds && beds >= wantedBeds) { points += 15; why.push("meets the bedroom requirement"); }
            if (r.propertyType && norm(p.type) === norm(r.propertyType)) { points += 10; why.push("matches the property type"); }
            const wantedFacilities = Array.isArray(r.facilities) ? r.facilities.map(String) : [];
            const matched = wantedFacilities.filter((f: string) => facilities.some((x: string) => norm(x).includes(norm(f))));
            if (wantedFacilities.length) { points += 15 * matched.length / wantedFacilities.length; if (matched.length) why.push("offers " + matched.join(", ")); }
            if (Number(r.minSize) > 0 && size >= Number(r.minSize)) points += 5;
            return { points, why };
          });
          const best = requirementScores.sort((a, b) => b.points - a.points)[0];
          score += best?.points || 0;
          reasons.push(...(best?.why || []));
        }

        if (savedProperties.length) {
          const similar = savedProperties.filter(s =>
            (norm(s.type) && norm(s.type) === norm(p.type)) ||
            (norm(s.area) && norm(s.area) === norm(p.area)) ||
            (Number(s.beds) && Math.abs(Number(s.beds) - beds) <= 1)
          );
          if (similar.length) {
            score += Math.min(15, similar.length * 5);
            if (similar.some(s => norm(s.type) === norm(p.type))) reasons.push("similar to a property you saved");
            if (similar.some(s => norm(s.area) === norm(p.area))) reasons.push("in an area you have shortlisted");
          }
        }

        if (p.verified) { score += 3; reasons.push("listing marked verified"); }
        if (Number(p.ownerRating) >= 4.5) { score += 2; reasons.push("high landlord rating"); }
        return {
          id: String(p.id), title: String(p.title || "Rental property"), area: String(p.area || ""),
          city: String(p.city || ""), rent, beds, baths, size, type: String(p.type || ""),
          facilities, verified: Boolean(p.verified), ownerRating: Number(p.ownerRating) || 0,
          score: Math.min(100, Math.round(score)), reasons: Array.from(new Set(reasons)).slice(0, 5)
        };
      })
      .filter(p => p.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    if (!candidates.length) {
      return NextResponse.json({ recommendations: [], message: "No available listings currently match your saved preferences. Try broadening your requirements." });
    }

    const explanations = new Map<string, string>();
    const apiKey = process.env.GROQ_API_KEY;
    if (apiKey) {
      try {
        const aiResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            messages: [
              { role: "system", content: "You explain rental recommendations. Use only the supplied listing facts and match reasons. Never invent amenities, neighbourhood facts, landlord behaviour, safety claims or market data. Return a JSON object with a recommendations array; each item must contain propertyId (string) and explanation (string). Keep each explanation to 1-2 short sentences. If the match is partial, say so honestly." },
              { role: "user", content: JSON.stringify(candidates.map(p => ({ propertyId: p.id, title: p.title, area: p.area, rent: p.rent, bedrooms: p.beds, bathrooms: p.baths, sizeSqYd: p.size, propertyType: p.type, facilities: p.facilities, verified: p.verified, landlordRating: p.ownerRating, matchScore: p.score, matchedReasons: p.reasons }))) }
            ],
            response_format: { type: "json_object" },
            temperature: 0.2,
            max_completion_tokens: 900
          }),
          cache: "no-store"
        });
        if (aiResponse.ok) {
          const aiData = await aiResponse.json();
          const raw = aiData.choices?.[0]?.message?.content;
          if (typeof raw === "string") {
            const parsed = JSON.parse(raw);
            const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
            for (const item of items) {
              if (typeof item.propertyId === "string" && typeof item.explanation === "string") {
                explanations.set(item.propertyId, item.explanation.trim().slice(0, 400));
              }
            }
          }
        }
      } catch (error) {
        console.error("AI recommendation explanations unavailable:", error);
      }
    }

    const recommendations = candidates.map(p => ({
      ...p,
      explanation: explanations.get(p.id) || (p.reasons.length
        ? "Recommended because it " + p.reasons.slice(0, 3).join(" and ") + "."
        : "This listing received a partial match based on your saved preferences.")
    }));
    return NextResponse.json({ recommendations, message: "Recommendations are ranked using your saved requirements, saved properties and current listing details." });
  } catch (error) {
    console.error("AI recommendations error:", error);
    return NextResponse.json({ error: "Something went wrong while generating recommendations." }, { status: 500 });
  }
}
