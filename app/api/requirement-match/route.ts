import { NextRequest, NextResponse } from "next/server";
import { FieldValue, getAdminAuth, getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";

type Requirement = {
  tenantId?: string;
  area?: string;
  city?: string;
  minRent?: number;
  maxRent?: number;
  bedrooms?: number;
  propertyType?: string;
  facilities?: string[];
  keyword?: string;
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function scoreAndMatch(requirement: Requirement, property: FirebaseFirestore.DocumentData) {
  const area = text(requirement.area).toLowerCase();
  const city = text(requirement.city).toLowerCase();
  const propertyArea = text(property.area).toLowerCase();
  const neighborhood = text(property.neighborhood).toLowerCase();
  const propertyCity = text(property.city).toLowerCase();

  const areaOk = !area || propertyArea.includes(area) || neighborhood.includes(area);
  const cityOk = !city || propertyCity.includes(city);
  const minRent = Number(requirement.minRent) || 0;
  const maxRent = Number(requirement.maxRent) || 0;
  const bedrooms = Number(requirement.bedrooms) || 0;
  const rent = Number(property.rent) || 0;
  const beds = Number(property.beds) || 0;
  const minOk = !minRent || rent >= minRent;
  const maxOk = !maxRent || rent <= maxRent;
  const bedsOk = !bedrooms || beds >= bedrooms;
  const propertyType = text(requirement.propertyType);
  const typeOk = !propertyType || property.type === propertyType;

  const requiredFacilities = Array.isArray(requirement.facilities)
    ? requirement.facilities.filter((item): item is string => typeof item === "string")
    : [];
  const propertyFacilities = Array.isArray(property.facilities)
    ? property.facilities.filter((item: unknown): item is string => typeof item === "string")
    : [];
  const facilitiesOk = requiredFacilities.length === 0 ||
    requiredFacilities.some((facility) =>
      propertyFacilities.some((item) => item.toLowerCase().includes(facility.toLowerCase()))
    );

  const keyword = text(requirement.keyword).toLowerCase().trim();
  const searchableText = [
    text(property.title),
    text(property.description),
    text(property.area),
    ...propertyFacilities,
  ].join(" ").toLowerCase();
  const keywordOk = !keyword || searchableText.includes(keyword);

  if (!(areaOk && cityOk && minOk && maxOk && bedsOk && typeOk && facilitiesOk && keywordOk)) {
    return null;
  }

  const weightedChecks = [
    { active: !!area, ok: areaOk, weight: 25 },
    { active: !!city, ok: cityOk, weight: 5 },
    { active: !!minRent, ok: minOk, weight: 10 },
    { active: !!maxRent, ok: maxOk, weight: 10 },
    { active: !!bedrooms, ok: bedsOk, weight: 15 },
    { active: !!propertyType, ok: typeOk, weight: 10 },
    { active: requiredFacilities.length > 0, ok: facilitiesOk, weight: 15 },
    { active: !!keyword, ok: keywordOk, weight: 10 },
  ].filter((item) => item.active);

  const totalWeight = weightedChecks.reduce((total, item) => total + item.weight, 0);
  const score = totalWeight
    ? Math.round(
        weightedChecks.reduce((total, item) => total + (item.ok ? item.weight : 0), 0) /
          totalWeight * 100
      )
    : 0;

  return { score, rent };
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!idToken) {
      return NextResponse.json({ error: "Please sign in to match your rental requirement." }, { status: 401 });
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();
    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Your session could not be verified. Please sign in again." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const requirementId = typeof body.requirementId === "string" ? body.requirementId.trim() : "";
    if (!requirementId || requirementId.length > 150) {
      return NextResponse.json({ error: "A valid requirement ID is required." }, { status: 400 });
    }

    const userSnapshot = await adminDb.collection("users").doc(decodedToken.uid).get();
    if (!userSnapshot.exists || userSnapshot.data()?.role !== "tenant") {
      return NextResponse.json({ error: "Only tenant accounts can match saved requirements." }, { status: 403 });
    }

    const requirementSnapshot = await adminDb.collection("requirements").doc(requirementId).get();
    if (!requirementSnapshot.exists) {
      return NextResponse.json({ error: "The saved rental requirement could not be found." }, { status: 404 });
    }
    const requirement = requirementSnapshot.data() as Requirement;
    if (requirement.tenantId !== decodedToken.uid) {
      return NextResponse.json({ error: "You can only match your own rental requirements." }, { status: 403 });
    }

    // Search currently available listings that already existed when the tenant saved this requirement.
    const propertiesSnapshot = await adminDb.collection("properties").where("available", "==", true).get();
    let checked = 0;
    let matched = 0;
    let created = 0;

    for (const propertyDocument of propertiesSnapshot.docs) {
      const property = propertyDocument.data();
      if (!property.ownerId || property.ownerId === decodedToken.uid) continue;
      checked += 1;

      const result = scoreAndMatch(requirement, property);
      if (!result) continue;
      matched += 1;

      const notificationRef = adminDb.collection("users")
        .doc(decodedToken.uid)
        .collection("notifications")
        .doc(propertyDocument.id + "_" + requirementId);

      const wasCreated = await adminDb.runTransaction(async (transaction) => {
        const existing = await transaction.get(notificationRef);
        if (existing.exists) return false;

        transaction.create(notificationRef, {
          type: "property_match",
          propertyId: property.id ?? (Number(propertyDocument.id) || propertyDocument.id),
          propertyTitle: text(property.title),
          area: text(property.area),
          rent: result.rent,
          matchScore: result.score,
          requirementId,
          read: false,
          message: "An existing property matches your saved rental requirement.",
          createdAt: FieldValue.serverTimestamp(),
        });
        return true;
      });

      if (wasCreated) created += 1;
    }

    return NextResponse.json({ success: true, checked, matched, created });
  } catch (error) {
    console.error("Requirement matching API error:", error);
    return NextResponse.json(
      { error: "Existing property matching could not be completed. Check the server configuration and try again." },
      { status: 500 }
    );
  }
}
