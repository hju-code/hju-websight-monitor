import { NextRequest, NextResponse } from "next/server";
import { withBase } from "../../../../config/base-path";
export async function GET(req: NextRequest) {
  return NextResponse.redirect(new URL(withBase("/login"), req.url));
}
