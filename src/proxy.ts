import { NextRequest, NextResponse } from "next/server";
import { chooseLocale, isLocale } from "@/lib/i18n";
import { browserPolicy } from "@/lib/browser-policy";

function renderPage(request: NextRequest) {
  const section = request.nextUrl.pathname.split("/")[2];
  if (section !== "admin" && section !== "support") return NextResponse.next();
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const policy = browserPolicy(nonce, section === "support");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const reply = NextResponse.next({ request: { headers } });
  reply.headers.set("Content-Security-Policy", policy);
  reply.headers.set("Cache-Control", "private, no-store");
  return reply;
}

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
    return renderPage(request);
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
