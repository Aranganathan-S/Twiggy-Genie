import crypto from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, users, type DietType } from "@/db/schema";
import { getCityCenter } from "@/lib/geo";

export const SESSION_COOKIE_NAME = "twiggy_session";

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    "local-dev-twiggy-genie-secret-key-change-in-production"
  );
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signSessionToken(userId: string): string {
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(userId)
    .digest("hex");
  return `${userId}.${sig}`;
}

export function verifySessionToken(cookieVal: string): string | null {
  const dotIdx = cookieVal.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const userId = cookieVal.slice(0, dotIdx);
  const sigHex = cookieVal.slice(dotIdx + 1);
  const expectedHex = crypto
    .createHmac("sha256", getAuthSecret())
    .update(userId)
    .digest("hex");
  const sigBuf = Buffer.from(sigHex, "hex");
  const expBuf = Buffer.from(expectedHex, "hex");
  if (sigBuf.length !== expBuf.length) return null;
  return crypto.timingSafeEqual(sigBuf, expBuf) ? userId : null;
}

export function normalizeDiet(raw?: string | null): DietType {
  const v = (raw ?? "veg").trim().toLowerCase();
  if (v === "veg" || v === "vegetarian") return "veg";
  if (v === "jain") return "jain";
  if (v === "eggetarian" || v === "egg") return "eggetarian";
  if (v === "nonveg" || v === "non-veg" || v === "non_veg") return "nonveg";
  throw new Error(
    `Invalid diet "${raw}". Must be one of: veg, jain, eggetarian, nonveg`
  );
}

export function normalizeAllergens(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      raw
        .map((a) => String(a).trim().toLowerCase())
        .filter((a) => a.length > 0)
    ),
  ];
}

export async function getUserByToken(token: string) {
  const rows = await db
    .select({ user: users })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(eq(apiTokens.token, token))
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function getUserById(userId: string) {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getOrCreateUserToken(userId: string): Promise<string> {
  const existing = await db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .limit(1);
  if (existing[0]) return existing[0].token;

  const token = `twg_${crypto.randomBytes(24).toString("hex")}`;
  await db.insert(apiTokens).values({
    token,
    userId,
    label: "web",
  });
  return token;
}

export async function resolveUserFromRequest(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    return await getUserByToken(token);
  }

  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (sessionCookie) {
    const userId = verifySessionToken(sessionCookie);
    if (userId) {
      return await getUserById(userId);
    }
  }
  return null;
}

export async function createEvalUserWithToken(input: {
  diet?: string;
  allergens?: unknown;
  city?: string;
  budget?: number;
  address?: string;
  name?: string;
}) {
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const city = (input.city || "Bengaluru").trim();
  const center = getCityCenter(city);
  const budget =
    typeof input.budget === "number" && Number.isFinite(input.budget) && input.budget > 0
      ? Math.round(input.budget)
      : 500;

  const userId = `usr_eval_${crypto.randomUUID()}`;
  const token = `twg_${crypto.randomBytes(24).toString("hex")}`;

  await db.insert(users).values({
    id: userId,
    email: `${userId}@eval.twiggy.local`,
    passwordHash: null,
    name: input.name || "Eval User",
    city,
    address: input.address || `Central ${city}`,
    lat: center.lat,
    lng: center.lng,
    diet,
    allergens,
    defaultBudget: budget,
  });

  await db.insert(apiTokens).values({
    token,
    userId,
    label: "eval",
  });

  return { token, userId, diet, allergens, city, budget };
}
