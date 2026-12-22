import { NextResponse } from "next/server";
import { z } from "zod";
import { createEvalUserWithToken } from "@/lib/auth";

const evalTokenSchema = z.object({
  diet: z.string().optional().default("veg"),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default("Bengaluru"),
  budget: z.number().positive().optional().default(500),
  address: z.string().optional(),
  name: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = evalTokenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid profile payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await createEvalUserWithToken(parsed.data);
    return NextResponse.json({
      token: result.token,
      userId: result.userId,
      profile: {
        diet: result.diet,
        allergens: result.allergens,
        city: result.city,
        budget: result.budget,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create eval token";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
