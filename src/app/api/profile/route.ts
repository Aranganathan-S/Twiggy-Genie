import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cartItems, users } from "@/db/schema";
import {
  getOrCreateUserToken,
  normalizeAllergens,
  normalizeDiet,
  resolveUserFromRequest,
} from "@/lib/auth";
import { getCityCenter } from "@/lib/geo";

const updateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().positive().optional(),
});

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const mcpToken = await getOrCreateUserToken(user.id);
  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      city: user.city,
      address: user.address,
      diet: user.diet,
      allergens: user.allergens,
      defaultBudget: user.defaultBudget,
    },
    mcpToken,
  });
}

export async function PATCH(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid profile update", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const nextCity = parsed.data.city?.trim() ?? user.city;
    const cityChanged =
      nextCity.toLowerCase() !== user.city.trim().toLowerCase();
    const center = getCityCenter(nextCity);
    const nextDiet = parsed.data.diet
      ? normalizeDiet(parsed.data.diet)
      : user.diet;
    const nextAllergens =
      parsed.data.allergens !== undefined
        ? normalizeAllergens(parsed.data.allergens)
        : user.allergens;

    const [updated] = await db
      .update(users)
      .set({
        name: parsed.data.name?.trim() ?? user.name,
        city: nextCity,
        address: parsed.data.address?.trim() ?? user.address,
        lat: center.lat,
        lng: center.lng,
        diet: nextDiet,
        allergens: nextAllergens,
        defaultBudget: parsed.data.defaultBudget ?? user.defaultBudget,
      })
      .where(eq(users.id, user.id))
      .returning();

    if (cityChanged) {
      await db.delete(cartItems).where(eq(cartItems.userId, user.id));
    }

    const mcpToken = await getOrCreateUserToken(user.id);
    return NextResponse.json({
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        city: updated.city,
        address: updated.address,
        diet: updated.diet,
        allergens: updated.allergens,
        defaultBudget: updated.defaultBudget,
      },
      mcpToken,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Profile update failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
