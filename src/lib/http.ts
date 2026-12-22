import { NextResponse } from "next/server";
import { CommerceError } from "@/lib/commerce";

export function handleApiError(err: unknown) {
  if (err instanceof CommerceError) {
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        details: err.details,
      },
      { status: err.statusCode }
    );
  }
  const message =
    err instanceof Error ? err.message : "Internal server error";
  return NextResponse.json({ error: message }, { status: 500 });
}
