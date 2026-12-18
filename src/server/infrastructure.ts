import "server-only";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import { fingerprint, safeEqual, token } from "./crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { z } from "zod";
import { routeLimits, type RouteLimit } from "@/lib/rate-limits";
import { postgresTls } from "./postgres-tls.mjs";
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
    public retryAfter?: number,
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
    database = postgres(url, {
      max: qa() ? 1 : 2,
      idle_timeout: 15,
      connect_timeout: 5,
      prepare: false,
      ssl: postgresTls(url),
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
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const timeout = AbortSignal.timeout(12000);
        const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
        return fetch(input, { ...init, signal });
      },
    },
  });
}
export function requireOrigin(request: Request, native = false) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")
    throw new Fault("origin", 403);
  const configured =
    process.env.SITE_ORIGIN ??
    (process.env.VERCEL === "1" ? "https://the-last-teacher.vercel.app" : request.url);
  const expected = new URL(configured).origin;
  if (origin ? origin !== expected : !native) throw new Fault("origin", 403);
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
function requestFingerprint(request: Request, purpose: string) {
  const value =
    process.env.VERCEL === "1"
      ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim()
      : ((qa() ? request.headers.get("x-tlt-qa-client") : null) ?? "127.0.0.1");
  return fingerprint(purpose + ":" + (value && isIP(value) ? value : "unknown"));
}
export async function rate(bucket: string, minutes: number, maximum: number) {
  const now = Date.now();
  const window = Math.floor(now / (60000 * minutes)) * minutes;
  const [row] =
    await db()`insert into public.support_rate(bucket,window_start) values (${bucket},${window})
    on conflict(bucket,window_start) do update set hits = public.support_rate.hits + 1
    where public.support_rate.hits < ${maximum}
    returning hits`;
  if (!row)
    throw new Fault("rate", 429, Math.max(1, Math.ceil(((window + minutes) * 60000 - now) / 1000)));
}
export async function limitRoute(request: Request, policy: RouteLimit) {
  const { minutes, client, global } = routeLimits[policy];
  await rate(requestFingerprint(request, policy), minutes, client);
  await rate("global:" + policy, minutes, global);
}

const session = "tlt_support";
const qaAdmin = "6b5b55a4-9b4c-4420-a799-cc0bf7520001";
// Keep the fingerprint namespace used by pre-migration single-use sessions.
const sessionFingerprint = (access: string) => fingerprint("single-use-session:" + access);
export async function login(email: string, password: string) {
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
    access = token();
  } else {
    const result = await supabase("public").auth.signInWithPassword({ email, password });
    if (result.error || !result.data.user || !result.data.session)
      throw new Fault("credentials", 401);
    id = result.data.user.id;
    access = result.data.session.access_token;
    expires = Math.min(result.data.session.expires_in ?? 3600, 3600);
  }
  await db().begin(async (sql) => {
    const [member] = await sql<Array<{ access_mode: AccessMode }>>`
      select access_mode from public.support_admins
      where user_id=${id} and active and activation_hash is null for update`;
    if (!member) throw new Fault("credentials", 401);
    if (member.access_mode === "single_session") {
      const [claimed] = await sql`update public.support_admins
        set single_used_at=now()
        where user_id=${id} and single_used_at is null
        returning user_id`;
      if (!claimed) throw new Fault("credentials", 401);
      await sql`insert into public.support_audit(actor,action,target) values(${id},'single_session_used',${id})`;
    }
    await sql`insert into public.support_sessions(fingerprint,user_id,expires_at)
      values(${sessionFingerprint(access)},${id},now()+make_interval(secs => ${expires}::double precision))`;
  });
  const jar = await cookies();
  jar.set(session, access, {
    httpOnly: true,
    secure: !qa(),
    sameSite: "strict",
    path: "/",
    maxAge: expires,
  });
}

export async function admin(permission?: Permission | "owner") {
  const value = (await cookies()).get(session)?.value;
  if (!value || value.length > 4096) throw new Fault("unauthorized", 401);
  const [member] = await db()<
    Array<{
      user_id: string;
      is_owner: boolean;
      permissions: Permission[];
      access_mode: AccessMode;
      active: boolean;
    }>
  >`select a.user_id,a.is_owner,a.permissions,a.access_mode,a.active
    from public.support_sessions s join public.support_admins a using(user_id)
    where s.fingerprint=${sessionFingerprint(value)} and s.expires_at>now() and a.activation_hash is null`;
  if (!member) throw new Fault("unauthorized", 401);
  if (!member.active) throw new Fault("forbidden", 403);
  if (!qa()) {
    const result = await supabase("public").auth.getUser(value);
    if (result.error || result.data.user?.id !== member.user_id)
      throw new Fault("unauthorized", 401);
  }
  const access = {
    id: member.user_id,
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
      const key = sessionFingerprint(access);
      await db().begin(async (sql) => {
        await sql`delete from public.support_sessions where fingerprint=${key}`;
        await sql`update public.support_admins set single_session_fingerprint=null,single_session_expires_at=null
          where single_session_fingerprint=${key}`;
      });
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
export const response = (payload: unknown, status = 200, retryAfter?: number) =>
  Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
    },
  });
export function failure(error: unknown) {
  if (error instanceof Fault)
    return response({ error: error.code }, error.status, error.retryAfter);
  console.error("[support]", error instanceof Error ? error.name : "unknown");
  return response({ error: "support_unavailable" }, 503);
}
