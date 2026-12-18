import { NextRequest, NextResponse } from "next/server";
import { chooseLocale, isLocale } from "@/lib/i18n";

export function proxy(request: NextRequest) {
  const first = request.nextUrl.pathname.split("/")[1];
  if (!first) {
    const url = request.nextUrl.clone();
    url.pathname =
      "/" +
      chooseLocale(
        request.headers.get("x-vercel-ip-country"),
        request.cookies.get("tlt_locale")?.value,
      );
    const reply = NextResponse.redirect(url);
    reply.headers.set("Cache-Control", "private, no-store");
    return reply;
  }
  if (!isLocale(first) || request.nextUrl.searchParams.get("language") !== "1")
    return NextResponse.next();
  const url = request.nextUrl.clone();
  url.searchParams.delete("language");
  const reply = NextResponse.redirect(url);
  reply.cookies.set("tlt_locale", first, {
    path: "/",
    sameSite: "lax",
    maxAge: 31536000,
    secure: url.protocol === "https:",
  });
  reply.headers.set("Cache-Control", "private, no-store");
  return reply;
}

export const config = { matcher: ["/", "/pt-br/:path*", "/en/:path*"] };
