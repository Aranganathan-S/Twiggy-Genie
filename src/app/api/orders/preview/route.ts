import { NextResponse } from "next/server";
import { resolveUserFromRequest } from "@/lib/auth";
import { previewOrder } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function POST(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await previewOrder(user));
  } catch (err) {
    return handleApiError(err);
  }
}
