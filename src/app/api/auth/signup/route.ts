import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { apiTokens, users } from "@/db/schema";
import {
  hashPassword,
  normalizeAllergens,
  normalizeDiet,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { getCityCenter } from "@/lib/geo";

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).max(80),
  city: z.string().min(1).default("Bengaluru"),
  address: z.string().min(1).default("Central Hub"),
  diet: z.string().default("veg"),
  allergens: z.array(z.string()).default([]),
  defaultBudget: z.number().int().positive().default(500),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid signup data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing[0]) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      );
    }

    const diet = normalizeDiet(parsed.data.diet);
    const allergens = normalizeAllergens(parsed.data.allergens);
    const center = getCityCenter(parsed.data.city);
    const userId = `usr_${crypto.randomUUID()}`;
    const mcpToken = `twg_${crypto.randomBytes(24).toString("hex")}`;

    await db.insert(users).values({
      id: userId,
      email,
      passwordHash: hashPassword(parsed.data.password),
      name: parsed.data.name.trim(),
      city: parsed.data.city.trim(),
      address: parsed.data.address.trim(),
      lat: center.lat,
      lng: center.lng,
      diet,
      allergens,
      defaultBudget: parsed.data.defaultBudget,
    });

    await db.insert(apiTokens).values({
      token: mcpToken,
      userId,
      label: "web",
    });

    const res = NextResponse.json({
      user: {
        id: userId,
        email,
        name: parsed.data.name.trim(),
        city: parsed.data.city.trim(),
        address: parsed.data.address.trim(),
        diet,
        allergens,
        defaultBudget: parsed.data.defaultBudget,
      },
      mcpToken,
    });

    res.cookies.set(SESSION_COOKIE_NAME, signSessionToken(userId), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Signup failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
