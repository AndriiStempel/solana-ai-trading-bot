import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Private-site gate (Next.js 16 proxy, formerly "middleware").
 *
 * Every page and API route is behind HTTP Basic Auth, checked on the server.
 * The password comes from the SITE_PASSWORD environment variable (set it in
 * Vercel, never in code). If SITE_PASSWORD is not set, the whole site stays
 * closed — nothing is served. The username is ignored; only the password is
 * checked. Optionally set SITE_USER to also require a username.
 *
 * This does not depend on Vercel's own deployment protection, so it works on
 * any plan, including the free one.
 */

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function unauthorized(): NextResponse {
  return new NextResponse("Authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="tradbot", charset="UTF-8"' },
  });
}

export function proxy(request: NextRequest): NextResponse {
  const password = process.env.SITE_PASSWORD;
  // No password configured -> the site is closed to everyone.
  if (!password) return new NextResponse("The site is closed.", { status: 503 });

  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const sep = decoded.indexOf(":");
    const user = sep >= 0 ? decoded.slice(0, sep) : "";
    const pass = sep >= 0 ? decoded.slice(sep + 1) : decoded;
    const wantUser = process.env.SITE_USER;
    const userOk = !wantUser || safeEqual(user, wantUser);
    if (userOk && safeEqual(pass, password)) return NextResponse.next();
  }
  return unauthorized();
}

// Gate everything, including static assets and API routes. Once the browser
// has the credentials it sends them with every request, so subresources load.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
