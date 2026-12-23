import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "kroinos_admin_session";
const SESSION_CONTEXT = "kroinos-admin-session-v2";
const SESSION_SECONDS = 12 * 60 * 60;

function getAccessKey() {
  return process.env.ADMIN_ACCESS_KEY?.trim() || "";
}

function getSessionSecret() {
  return process.env.ADMIN_SESSION_SECRET?.trim() || (process.env.NODE_ENV === "production" ? "" : getAccessKey());
}

function digest(value) {
  return createHash("sha256").update(String(value)).digest();
}

function safeEqual(left, right) {
  return timingSafeEqual(digest(left), digest(right));
}

function signSession(payload) {
  const secret = getSessionSecret();
  if (!isAdminConfigured() || !secret) return "";
  return createHmac("sha256", secret).update(SESSION_CONTEXT).update(".").update(payload).digest("hex");
}

export function isAdminConfigured() {
  return getAccessKey().length >= 12 && (process.env.NODE_ENV !== "production" || getSessionSecret().length >= 32);
}

export function verifyAdminKey(candidate) {
  const expected = getAccessKey();
  if (!isAdminConfigured() || typeof candidate !== "string") return false;
  return safeEqual(candidate, expected);
}

export async function hasAdminSession() {
  const received = (await cookies()).get(ADMIN_COOKIE_NAME)?.value || "";
  const parts = received.split(".");
  if (parts.length !== 3 || !/^\d{10}$/.test(parts[0]) || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{64}$/.test(parts[2])) return false;
  const now = Math.floor(Date.now() / 1000);
  const expires = Number(parts[0]);
  if (expires <= now || expires > now + SESSION_SECONDS) return false;
  const expected = signSession(parts[0] + "." + parts[1]);
  return Boolean(expected && safeEqual(parts[2], expected));
}

export async function createAdminSession() {
  const payload = (Math.floor(Date.now() / 1000) + SESSION_SECONDS) + "." + randomBytes(16).toString("hex");
  const signature = signSession(payload);
  if (!signature) throw new Error("Admin access is not configured.");
  const token = payload + "." + signature;

  (await cookies()).set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS
  });
}

export async function clearAdminSession() {
  (await cookies()).set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0
  });
}
