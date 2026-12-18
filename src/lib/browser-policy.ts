export function browserPolicy(nonce?: string, allowStorage = false) {
  const configured = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const storage =
    allowStorage && configured?.startsWith("https://") ? new URL(configured).origin : "";
  const dev = process.env.NODE_ENV !== "production";
  const scripts = nonce ? `'self' 'nonce-${nonce}' 'strict-dynamic'` : "'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src ${scripts}${dev ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "media-src 'self'",
    `connect-src 'self'${storage ? " " + storage : ""}${dev ? " ws: wss:" : ""}`,
  ].join("; ");
}
