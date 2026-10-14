import { NextResponse, type NextRequest } from "next/server";

/** The app has no server actions, so requests claiming to call one are scanners. */
export function middleware(request: NextRequest) {
  if (request.headers.has("next-action")) return new NextResponse(null, { status: 404 });
  return NextResponse.next();
}

export const config = {
  matcher: [{ source: "/((?!_next/static|_next/image|assets|favicon).*)", has: [{ type: "header", key: "next-action" }] }],
};
