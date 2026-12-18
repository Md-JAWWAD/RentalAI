import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb, FieldValue } from "@/lib/firebase-admin";

export const runtime = "nodejs";

type RentalRequirement = {
  tenantId?: string;
  createdAt?: { toMillis?: () => number } | null;
  area?: string;
  city?: string;
  minRent?: number;
  maxRent?: number;
  bedrooms?: number;
  propertyType?: string;
  facilities?: string[];
  keyword?: string;
};

function timestampMillis(value: any): number {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const idToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!idToken) {
      return NextResponse.json({ error: "Please sign in to publish a property." }, { status: 401 });
    }

    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Your session could not be verified. Please sign in again." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const propertyId = typeof body.propertyId === "string"
      ? body.propertyId.trim()
      : typeof body.propertyId === "number"
        ? String(body.propertyId)
        : "";

    if (!propertyId || propertyId.length > 100) {
      return NextResponse.json({ error: "A valid property ID is required." }, { status: 400 });
    }

    const userSnapshot = await adminDb.collection("users").doc(decodedToken.uid).get();
    const role = userSnapshot.data()?.role;
    if (!userSnapshot.exists || !["landlord", "admin"].includes(role)) {
      return NextResponse.json({ error: "Only landlords can run property matching." }, { status: 403 });
    }

    const propertyRef = adminDb.collection("properties").doc(propertyId);
    const propertySnapshot = await propertyRef.get();
    if (!propertySnapshot.exists) {
      return NextResponse.json({ error: "The published property could not be found." }, { status: 404 });
    }

    const property = propertySnapshot.data()!;
    if (property.ownerId !== decodedToken.uid && role !== "admin") {
      return NextResponse.json({ error: "You can only run matching for your own property." }, { status: 403 });
    }
    if (property.available !== true) {
      return NextResponse.json({ error: "This property is not currently available for matching." }, { status: 400 });
    }

    const propertyTime = timestampMillis(property.createdAt);
    if (!propertyTime) {
      return NextResponse.json({ error: "The property creation timestamp is missing. Please try again." }, { status: 409 });
    }

    // This demo scans saved requirements in Firestore. For a large production dataset,
    // add indexed filters/pagination or move matching to a trusted background worker.
    const requirementsSnapshot = await adminDb.collection("requirements").get();
    let checked = 0;
    let matched = 0;
    let created = 0;

    for (const requirementDocument of requirementsSnapshot.docs) {
      const requirement = requirementDocument.data() as RentalRequirement;
      const tenantId = requirement.tenantId;
      if (!tenantId || tenantId === decodedToken.uid) continue;

      const requirementTime = timestampMillis(requirement.createdAt);
      // Only notify for requirements that existed before this new listing.
      if (requirementTime && propertyTime <= requirementTime) continue;

      checked += 1;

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
        continue;
      }

      matched += 1;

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

      const notificationId = propertyId + "_" + requirementDocument.id;
      const notificationRef = adminDb
        .collection("users")
        .doc(tenantId)
        .collection("notifications")
        .doc(notificationId);

      const wasCreated = await adminDb.runTransaction(async (transaction) => {
        const existingNotification = await transaction.get(notificationRef);
        if (existingNotification.exists) return false;

        transaction.create(notificationRef, {
          type: "property_match",
          propertyId: property.id ?? Number(propertyId) || propertyId,
          propertyTitle: text(property.title),
          area: text(property.area),
          rent,
          matchScore: score,
          requirementId: requirementDocument.id,
          read: false,
          message: "A new property matches your saved rental requirement.",
          createdAt: FieldValue.serverTimestamp(),
        });
        return true;
      });

      if (wasCreated) created += 1;
    }

    return NextResponse.json({ success: true, checked, matched, created });
  } catch (error) {
    console.error("Property matching API error:", error);
    return NextResponse.json(
      { error: "Property matching could not be completed. Check the server configuration and try again." },
      { status: 500 }
    );
  }
}
