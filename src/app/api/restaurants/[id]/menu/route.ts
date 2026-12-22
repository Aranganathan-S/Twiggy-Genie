import { NextResponse } from "next/server";
import { resolveUserFromRequest } from "@/lib/auth";
import { getMenu } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const result = await getMenu(user, {
      restaurantId: id,
      includeUnsafe: url.searchParams.get("includeUnsafe") === "true",
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
