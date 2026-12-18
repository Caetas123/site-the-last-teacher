import "server-only";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import { fingerprint, safeEqual } from "./crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  allows,
  type AccessMode,
  type Permission,
  type TeamAccess,
} from "@/features/admin/permissions";

export class Fault extends Error {
  constructor(
    public code: string,
    public status = 400,
  ) {
    super(code);
  }
}
export const qa = () => process.env.TLT_QA === "1" && !process.env.VERCEL;
const env = (...names: string[]) => names.map((name) => process.env[name]).find(Boolean);
export function supportAvailable() {
  return Boolean(
    env("DATABASE_URL", "POSTGRES_URL", "SUPABASE_POSTGRES_URL") &&
    /^[a-f0-9]{64}$/i.test(process.env.SUPPORT_ENCRYPTION_KEY ?? "") &&
    /^[a-f0-9]{64}$/i.test(process.env.SUPPORT_HMAC_KEY ?? "") &&
    (qa() ||
      (env("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL") &&
        env("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"))),
  );
}
let database: ReturnType<typeof postgres> | undefined;
export function db() {
  const url = env("DATABASE_URL", "POSTGRES_URL", "SUPABASE_POSTGRES_URL");
  if (!url) throw new Fault("support_unavailable", 503);
  if (!database) {
    const loopback = ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
    database = postgres(url, {
      max: qa() ? 1 : 2,
      idle_timeout: 15,
      connect_timeout: 5,
      prepare: false,
      ssl: loopback ? false : "require",
    });
  }
  return database;
}
export function supabase(mode: "service" | "public" = "service") {
  const url = env("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const key =
    mode === "service"
      ? env("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY")
      : env(
          "SUPABASE_PUBLISHABLE_KEY",
          "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
          "NEXT_PUBLIC_SUPABASE_ANON_KEY",
          "SUPABASE_ANON_KEY",
        );
  if (!url || !key || !url.startsWith("https://")) throw new Fault("support_unavailable", 503);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export function requireOrigin(request: Request, native = false) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  const host = request.headers.get("host");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")
    throw new Fault("origin", 403);
  const url = new URL(request.url);
  const allowed = [
    url.origin,
    ...(host && /^[\w.:[\]-]+$/.test(host) ? [`${qa() ? "http" : "https"}://${host}`] : []),
  ];
  if (origin ? !allowed.includes(origin) : !native) throw new Fault("origin", 403);
}
export async function readJson<T>(request: Request, schema: z.ZodType<T>, limit = 20000) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    throw new Fault("json", 415);
  if (Number(request.headers.get("content-length")) > limit) throw new Fault("size", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new Fault("json");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      length += item.value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new Fault("size", 413);
      }
      chunks.push(item.value);
    }
  } finally {
    reader.releaseLock();
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Fault("json");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Fault("validation");
  return parsed.data;
}
export function requestFingerprint(request: Request, purpose: string) {
  const value =
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ??
    (process.env.VERCEL === "1"
      ? request.headers.get("x-forwarded-for")?.split(",")[0].trim()
      : "127.0.0.1");
  return fingerprint(purpose + ":" + (value && isIP(value) ? value : "unknown"));
}
export async function rate(bucket: string, minutes: number, maximum: number) {
  const window = Math.floor(Date.now() / (60000 * minutes)) * minutes;
  const [row] =
    await db()`insert into public.support_rate(bucket,window_start) values (${bucket},${window})
    on conflict(bucket,window_start) do update set hits = public.support_rate.hits + 1 returning hits`;
  if (row.hits > maximum) throw new Fault("rate", 429);
}

const session = "tlt_support";
const qaAdmin = "6b5b55a4-9b4c-4420-a799-cc0bf7520001";
const singleSessionFingerprint = (access: string) => fingerprint("single-use-session:" + access);
export async function login(request: Request, email: string, password: string) {
  await rate(requestFingerprint(request, "login"), 15, 12);
  await rate(fingerprint("account:" + email.toLowerCase()), 15, 20);
  let id: string, access: string, expires: number;
  if (qa()) {
    if (
      email === "qa@example.test" &&
      process.env.TLT_QA_PASSWORD &&
      safeEqual(password, process.env.TLT_QA_PASSWORD)
    ) {
      id = qaAdmin;
    } else {
      const [local] = await db()<Array<{ user_id: string; password_hash: string }>>`
        select a.user_id, q.password_hash from public.support_admins a
        join tlt_qa_auth q using(user_id) where a.email=${email.toLowerCase()}
      `;
      if (!local || !safeEqual(local.password_hash, fingerprint("qa-auth:" + password)))
        throw new Fault("credentials", 401);
      id = local.user_id;
    }
    expires = 1800;
    const payload = `${id}.${Date.now() + expires * 1000}`;
    access = payload + "." + fingerprint(payload);
  } else {
    const result = await supabase("public").auth.signInWithPassword({ email, password });
    if (result.error || !result.data.user || !result.data.session)
      throw new Fault("credentials", 401);
    id = result.data.user.id;
    access = result.data.session.access_token;
    expires = Math.min(result.data.session.expires_in ?? 3600, 3600);
  }
  const member = await staff(id);
  if (!member) throw new Fault("credentials", 401);
  if (member.access_mode === "single_session") {
    await db().begin(async (sql) => {
      const [claimed] = await sql`update public.support_admins
        set single_used_at=now(), single_session_fingerprint=${singleSessionFingerprint(access)},
          single_session_expires_at=now()+make_interval(secs => ${expires}::double precision)
        where user_id=${id} and active and activation_hash is null
          and access_mode='single_session' and single_used_at is null
        returning user_id`;
      if (!claimed) throw new Fault("single_session_used", 401);
      await sql`insert into public.support_audit(actor,action,target) values(${id},'single_session_used',${id})`;
    });
  }
  const jar = await cookies();
  jar.set(session, access, {
    httpOnly: true,
    secure: !qa(),
    sameSite: "strict",
    path: "/",
    maxAge: expires,
  });
}

async function staff(id: string) {
  const [row] = await db()<
    Array<{
      is_owner: boolean;
      permissions: Permission[];
      access_mode: AccessMode;
      live_single_session: string | null;
    }>
  >`
    select is_owner,permissions,access_mode,
      case when single_session_expires_at>now() then single_session_fingerprint end as live_single_session
    from public.support_admins
    where user_id=${id} and active and activation_hash is null
  `;
  return row;
}
export async function admin(permission?: Permission | "owner") {
  const value = (await cookies()).get(session)?.value;
  if (!value) throw new Fault("unauthorized", 401);
  let id: string;
  if (qa()) {
    const [actor, expiry, sig] = value.split(".");
    if (
      !sig ||
      !z.uuid().safeParse(actor).success ||
      !(Number(expiry) > Date.now()) ||
      !safeEqual(sig, fingerprint(actor + "." + expiry))
    )
      throw new Fault("unauthorized", 401);
    id = actor;
  } else {
    const result = await supabase("public").auth.getUser(value);
    if (result.error || !result.data.user) throw new Fault("unauthorized", 401);
    id = result.data.user.id;
  }
  const member = await staff(id);
  if (!member) throw new Fault("forbidden", 403);
  if (
    member.access_mode === "single_session" &&
    (!member.live_single_session ||
      !safeEqual(member.live_single_session, singleSessionFingerprint(value)))
  ) {
    throw new Fault("unauthorized", 401);
  }
  const access = {
    id,
    isOwner: member.is_owner,
    permissions: member.permissions,
    accessMode: member.access_mode,
  };
  if (
    (permission === "owner" && !access.isOwner) ||
    (permission && permission !== "owner" && !allows(access, permission))
  )
    throw new Fault("forbidden", 403);
  return access;
}
export function teamAccess(access: TeamAccess): TeamAccess {
  return {
    isOwner: access.isOwner,
    permissions: access.permissions,
    accessMode: access.accessMode,
  };
}
export async function logout() {
  const jar = await cookies();
  const access = jar.get(session)?.value;
  try {
    if (access) {
      await db()`update public.support_admins set single_session_fingerprint=null,single_session_expires_at=null
        where single_session_fingerprint=${singleSessionFingerprint(access)}`;
    }
  } finally {
    jar.delete(session);
  }
}
export const readReportId = (id: string) => {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) throw new Fault("invalid_id", 404);
  return parsed.data;
};
export const response = (payload: unknown, status = 200) =>
  Response.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });
export function failure(error: unknown) {
  if (error instanceof Fault) return response({ error: error.code }, error.status);
  console.error("[support]", error instanceof Error ? error.name : "unknown");
  return response({ error: "support_unavailable" }, 503);
}
