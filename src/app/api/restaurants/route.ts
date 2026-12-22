import { NextResponse } from "next/server";
import { resolveUserFromRequest } from "@/lib/auth";
import { searchRestaurants } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function GET(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(req.url);
    const num = (k: string) => {
      const v = url.searchParams.get(k);
      if (!v) return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };

    const result = await searchRestaurants(user, {
      city: url.searchParams.get("city") ?? undefined,
      cuisine: url.searchParams.get("cuisine") ?? undefined,
      query: url.searchParams.get("q") ?? undefined,
      vegOnly: url.searchParams.get("vegOnly") === "true",
      jainOnly: url.searchParams.get("jainOnly") === "true",
      maxPrice: num("maxPrice"),
      minRating: num("minRating"),
      maxEtaMinutes: num("maxEta"),
      minSpiceLevel: num("minSpice"),
      maxSpiceLevel: num("maxSpice"),
      includeClosed: url.searchParams.get("includeClosed") !== "false",
      limit: num("limit"),
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
