import { NextRequest } from "next/server";
import { getAdminAuth } from "./firebase-admin";

export async function verifyRequestUser(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;

  const token = authorization.slice(7).trim();
  if (!token || token.length > 10000) return null;

  try {
    return await getAdminAuth().verifyIdToken(token, true);
  } catch (error: any) {
    // Log only the verification error metadata. Never log the ID token.
    console.error("Firebase ID token verification failed:", {
      code: error?.code || "unknown",
      message: error?.message || "No error message"
    });
    return null;
  }
}

export async function readJsonObject(
  request: NextRequest,
  maxBytes = 16 * 1024
): Promise<Record<string, unknown> | null> {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxBytes) return null;

  const raw = await request.text();
  if (!raw || new TextEncoder().encode(raw).byteLength > maxBytes) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
