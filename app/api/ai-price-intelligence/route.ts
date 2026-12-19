import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "../../../lib/firebase-admin";

export const runtime = "nodejs";

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!idToken) return NextResponse.json({ error: "Please sign in to analyze rental prices." }, { status: 401 });

    try {
      await getAdminAuth().verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Your session could not be verified. Please sign in again." }, { status: 401 });
    }

    const body = await request.json();
    const propertyId = typeof body.propertyId === "string" ? body.propertyId.trim() : String(body.propertyId || "");
    if (!propertyId || propertyId.length > 150) return NextResponse.json({ error: "A valid property ID is required." }, { status: 400 });

    const db = getAdminDb();
    const propertySnap = await db.collection("properties").doc(propertyId).get();
    if (!propertySnap.exists) return NextResponse.json({ error: "This property could not be found." }, { status: 404 });
    const property = propertySnap.data() || {};
    const askingRent = Number(property.rent);
    if (!Number.isFinite(askingRent) || askingRent <= 0) return NextResponse.json({ error: "This property does not have a valid monthly rent." }, { status: 400 });

    const area = String(property.area || property.neighborhood || "").trim();
    const neighborhood = String(property.neighborhood || "").trim();
    const city = String(property.city || "Karachi").trim();
    const type = String(property.type || "").trim();
    const beds = Number(property.beds) || 0;
    if (!area || !type) return NextResponse.json({ error: "The listing needs an area and property type for comparison." }, { status: 400 });

    const listingsSnap = await db.collection("properties").get();
    const normalize = (value: unknown) => String(value || "").trim().toLowerCase();
    const all = listingsSnap.docs
      .filter(doc => doc.id !== propertyId)
      .map(doc => ({ id: doc.id, ...(doc.data() || {}) }))
      .filter((item: any) => item.available !== false && Number(item.rent) > 0);
    const sameCityType = all.filter((item: any) =>
      normalize(item.city || "Karachi") === normalize(city) && normalize(item.type) === normalize(type)
    );
    const sameArea = sameCityType.filter((item: any) =>
      normalize(item.area) === normalize(area) ||
      (neighborhood && normalize(item.neighborhood) === normalize(neighborhood))
    );
    let comparables = sameArea.filter((item: any) => !beds || Math.abs((Number(item.beds) || 0) - beds) <= 1);
    let comparisonScope = "same area, property type and bedroom count (within one bedroom)";
    if (comparables.length < 3) {
      comparables = sameArea;
      comparisonScope = "same area and property type";
    }
    if (comparables.length < 3) {
      comparables = sameCityType;
      comparisonScope = "same city and property type";
    }

    const rents = comparables.map((item: any) => Number(item.rent)).filter((value: number) => Number.isFinite(value) && value > 0);
    if (rents.length < 3) {
      return NextResponse.json({
        status: "insufficient_data",
        message: "RentalAI needs at least 3 comparable active listings before it can provide a responsible price estimate.",
        comparableCount: rents.length,
        area, city, propertyType: type, askingRent,
        source: "RentalAI platform listings only",
        disclaimer: "This demo does not use verified external market transaction data. Do not treat this result as an official market valuation."
      });
    }

    const benchmark = median(rents);
    const low = Math.round(benchmark * 0.9 / 1000) * 1000;
    const high = Math.round(benchmark * 1.1 / 1000) * 1000;
    const differencePercent = Math.round(((askingRent - benchmark) / benchmark) * 100);
    const status = askingRent < low ? "below_market" : askingRent > high ? "above_market" : "fair_market";
    let explanation = status === "below_market"
      ? "The asking rent is below the platform comparison range. Confirm the property's condition, facilities and listing details before drawing a conclusion."
      : status === "above_market"
      ? "The asking rent is above the platform comparison range. The landlord may wish to review the price against the property's condition, size and facilities."
      : "The asking rent is within the platform comparison range for the available comparable listings.";

    const apiKey = process.env.GROQ_API_KEY;
    if (apiKey) {
      try {
        const aiResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            messages: [
              { role: "system", content: "Explain rental price comparisons using only the supplied calculated figures. Do not claim these are official market rates or use outside knowledge. Mention that the comparison is based only on active listings in this platform. Keep the explanation to 2 short sentences." },
              { role: "user", content: JSON.stringify({ city, area, type, beds, askingRent, comparableCount: rents.length, medianRent: benchmark, comparisonRange: { low, high }, differencePercent, status, comparisonScope }) }
            ],
            temperature: 0.2,
            max_completion_tokens: 180
          }),
          cache: "no-store"
        });
        if (aiResponse.ok) {
          const aiData = await aiResponse.json();
          const generated = aiData.choices?.[0]?.message?.content;
          if (typeof generated === "string" && generated.trim()) explanation = generated.trim().slice(0, 500);
        }
      } catch (error) {
        console.error("AI price explanation unavailable:", error);
      }
    }

    return NextResponse.json({
      status, askingRent, estimatedLow: low, estimatedHigh: high,
      medianRent: benchmark, differencePercent, comparableCount: rents.length,
      comparisonScope, explanation,
      source: "RentalAI platform listings only",
      disclaimer: "This is an indicative demo estimate, not a verified market valuation. Results depend on the quantity and quality of listings available on this platform."
    });
  } catch (error) {
    console.error("Rental price intelligence error:", error);
    return NextResponse.json({ error: "Something went wrong while analyzing this rental price." }, { status: 500 });
  }
}
