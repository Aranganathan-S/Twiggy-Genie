import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveUserFromRequest } from "@/lib/auth";
import { addToCart, clearCart, viewCart } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

const addCartSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(0).default(1),
  mode: z.enum(["increment", "set"]).default("increment"),
  replaceCartIfDifferentRestaurant: z.boolean().optional(),
});

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await viewCart(user));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const parsed = addCartSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid cart request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const cart = await addToCart(user, parsed.data);
    return NextResponse.json(cart);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await clearCart(user));
  } catch (err) {
    return handleApiError(err);
  }
}
