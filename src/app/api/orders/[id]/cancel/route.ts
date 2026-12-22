import { NextResponse } from "next/server";
import { resolveUserFromRequest } from "@/lib/auth";
import { cancelOrder } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    return NextResponse.json(await cancelOrder(user, { orderId: id }));
  } catch (err) {
    return handleApiError(err);
  }
}
