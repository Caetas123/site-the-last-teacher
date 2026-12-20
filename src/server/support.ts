import { randomInt, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { decrypt, encrypt, fingerprint, safeEqual, token } from "./crypto";
import {
  componentSchema,
  diagnosticSchema,
  Mime,
  reportSchema,
  sitePatchSchema,
  statusSchema,
} from "@/lib/contracts";
import {
  admin,
  db,
  failure,
  Fault,
  limitRoute,
  login,
  logout,
  rate,
  readJson,
  readReportId,
  requireOrigin,
  response,
} from "./infrastructure";
import {
  fixtureAccess,
  removeFiles,
  signDownload,
  signUpload,
  type StoredFile,
  validateStored,
} from "./storage";

const maxStorage = 700_000_000;
const maxUnverifiedFile = 25_000_000;
const uploadCleanupDelay = "3 hours";
type Report = {
  id: string;
  kind: string;
  component: string;
  locale: string;
  status: string;
  payload: string;
  created_at: Date;
  updated_at: Date;
  proof_hash: string | null;
};

export async function report(request: Request) {
  requireOrigin(request);
  await limitRoute(request, "report");
  const data = await readJson(request, reportSchema);
  const id = randomUUID(),
    proof = token();
  const files = data.files.map((file) => {
    const fileId = randomUUID();
    return {
      id: fileId,
      object_key: `${id}/${fileId}.${Mime[file.type]}`,
      media_type: file.type,
      size_bytes: file.size,
    };
  });
  const ciphertext = encrypt(id, {
    title: data.title,
    description: data.description,
    steps: data.steps,
    expected: data.expected,
    version: data.version,
    contact: data.contact,
  });
  await db().begin(async (sql) => {
    if (files.length) {
      await sql`select pg_advisory_xact_lock(754191)`;
      const [row] =
        await sql`select coalesce(sum(case when ready then size_bytes else ${maxUnverifiedFile}::integer end),0) as total from public.support_files`;
      if (Number(row.total) + files.length * maxUnverifiedFile > maxStorage)
        throw new Fault("storage_full", 413);
    }
    await sql`insert into public.support_reports(id,kind,component,locale,payload,proof_hash)
      values (${id},${data.kind},${data.component},${data.locale},${ciphertext},${files.length ? fingerprint(proof) : null})`;
    for (const file of files)
      await sql`insert into public.support_files ${sql({ ...file, report_id: id })}`;
  });
  try {
    return response(
      {
        id,
        proof: files.length ? proof : null,
        uploads: await Promise.all(
          files.map(async (file) => ({
            id: file.id,
            url: await signUpload(file.object_key),
            type: file.media_type,
          })),
        ),
      },
      201,
    );
  } catch {
    // The report is already saved. Pending reservations are cleared by daily maintenance.
    return response({ id, proof: null, uploads: [], warning: "upload_unavailable" }, 201);
  }
}

async function finishUpload(request: Request, id: string) {
  requireOrigin(request);
  await limitRoute(request, "completion");
  const { proof } = await readJson(
    request,
    z.object({ proof: z.string().regex(/^[\w-]{43}$/) }).strict(),
    400,
  );
  const [row] = await db()<Report[]>`
    select * from public.support_reports where id=${id} and deleted_at is null`;
  if (
    !row?.proof_hash ||
    !safeEqual(row.proof_hash, fingerprint(proof)) ||
    Date.now() - new Date(row.created_at).getTime() > 2 * 60 * 60 * 1000
  )
    throw new Fault("invalid_receipt", 403);
  const files = await db()<StoredFile[]>`select * from public.support_files where report_id=${id}`;
  for (const file of files) {
    if (file.ready || file.rejected) continue;
    const state = await validateStored(file);
    if (state !== "pending")
      await db()`update public.support_files set ready=${state === "ready"}, rejected=${state === "rejected"}
        where id=${file.id} and not ready and not rejected`;
  }
  const results = await db()<Pick<StoredFile, "id" | "ready" | "rejected">[]>`
    select id,ready,rejected from public.support_files where report_id=${id}`;
  const verified = results.filter((file) => file.ready).map((file) => file.id);
  const rejected = results.filter((file) => file.rejected).length;
  const pending = results.length - verified.length - rejected;
  if (!pending) await db()`update public.support_reports set proof_hash=null where id=${id}`;
  return response({ id, verified, pending, rejected });
}

async function diagnostic(request: Request) {
  requireOrigin(request, true);
  await limitRoute(request, "diagnostic");
  const { eventId, component, locale, ...diagnostic } = await readJson(
    request,
    diagnosticSchema,
    2000,
  );
  const payload = encrypt(eventId, { title: diagnostic.code, diagnostic });
  await db()`insert into public.support_reports(id,kind,component,locale,payload)
    values(${eventId},'diagnostic',${component},${locale},${payload}) on conflict(id) do nothing`;
  return response({ id: eventId }, 201);
}

async function list(request: Request) {
  const params = new URL(request.url).searchParams;
  const status = statusSchema.safeParse(params.get("status"));
  const component = componentSchema.safeParse(params.get("component"));
  const offset = Math.min(10000, Math.max(0, Number.parseInt(params.get("offset") ?? "0") || 0));
  const filterStatus = status.success ? status.data : null,
    filterComponent = component.success ? component.data : null;
  const rows = await db()<Report[]>`select * from public.support_reports
    where deleted_at is null and (${filterStatus}::text is null or status=${filterStatus}) and (${filterComponent}::text is null or component=${filterComponent})
    order by created_at desc,id desc limit 41 offset ${offset}`;
  return response({
    more: rows.length > 40,
    rows: rows.slice(0, 40).map((row) => {
      const { id, kind, component, locale, status, created_at } = row;
      const { title } = decrypt<{ title: string }>(id, row.payload);
      return { id, kind, component, locale, status, created_at, detail: { title } };
    }),
  });
}
function toDto({ id, kind, component, locale, status, created_at, updated_at, payload }: Report) {
  return {
    id,
    kind,
    component,
    locale,
    status,
    created_at,
    updated_at,
    detail: decrypt<Record<string, unknown>>(id, payload),
  };
}

async function detail(id: string) {
  const [row] = await db()<Report[]>`
    select * from public.support_reports where id=${id} and deleted_at is null`;
  if (!row) throw new Fault("not_found", 404);
  const files = await db()<
    StoredFile[]
  >`select id,media_type,size_bytes,ready,rejected from public.support_files where report_id=${id} order by created_at`;
  return response({ report: toDto(row), files });
}

async function changeStatus(request: Request, actor: string, id: string) {
  const { status } = await readJson(request, z.object({ status: statusSchema }).strict(), 500);
  await db().begin(async (sql) => {
    const [row] = await sql`update public.support_reports set status=${status},updated_at=now()
        where id=${id} and deleted_at is null returning id`;
    if (!row) throw new Fault("not_found", 404);
    await sql`insert into public.support_audit(actor,action,target) values(${actor},${"status:" + status},${id})`;
  });
  return response({ id, status });
}
async function getAttachment(id: string, actor: string) {
  const [file] = await db()<
    StoredFile[]
  >`select f.* from public.support_files f join public.support_reports r on r.id=f.report_id
    where f.id=${id} and f.ready and r.deleted_at is null`;
  if (!file) throw new Fault("not_found", 404);
  const url = await signDownload(file.object_key);
  await db()`insert into public.support_audit(actor,action,target) values(${actor},'attachment_read',${id})`;
  return new Response(null, {
    status: 303,
    headers: { Location: url, "Cache-Control": "private, no-store" },
  });
}
async function deleteReport(id: string, actor: string) {
  await db().begin(async (sql) => {
    const [row] = await sql<{ wait_for_upload: boolean }[]>`
      select created_at > now()-${uploadCleanupDelay}::interval as wait_for_upload
      from public.support_reports where id=${id} and deleted_at is null for update`;
    if (!row) throw new Fault("not_found", 404);
    const files = await sql<StoredFile[]>`select * from public.support_files where report_id=${id}`;
    // Keep reservations until the signed upload links have expired.
    if (files.length && row.wait_for_upload) {
      await sql`update public.support_reports set deleted_at=now(),proof_hash=null where id=${id}`;
    } else {
      await removeFiles(files.map((file) => file.object_key));
      await sql`delete from public.support_reports where id=${id}`;
    }
    await sql`insert into public.support_audit(actor,action,target) values(${actor},'delete',${id})`;
  });
  return response({ id });
}
async function publishNote(request: Request, actor: string) {
  const { version, pt, en } = await readJson(request, sitePatchSchema, 10000);
  await db().begin(async (sql) => {
    const [row] = await sql`insert into public.site_patches(version,pt,en)
      values(${version},${pt},${en}) on conflict do nothing returning version`;
    if (!row) throw new Fault("version_exists", 409);
    await sql`insert into public.support_audit(actor,action,target) values(${actor},'site_patch',${version})`;
  });
  return response({ version }, 201);
}
async function maintain(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", "Bearer " + secret))
    throw new Fault("unauthorized", 401);
  await limitRoute(request, "maintenance");
  const expired = await db()<
    StoredFile[]
  >`select f.* from public.support_files f join public.support_reports r on r.id=f.report_id
    where (f.ready=false and f.created_at < now()-interval '1 day') or r.created_at < now()-interval '180 days'
    or (r.status in ('resolved','closed') and r.updated_at < now()-interval '90 days')
    or (r.deleted_at is not null and r.created_at < now()-${uploadCleanupDelay}::interval) limit 250`;
  await removeFiles(expired.map((file) => file.object_key));
  if (expired.length)
    await db()`delete from public.support_files where id in ${db()(expired.map((file) => file.id))}`;
  await db()`delete from public.support_reports r where not exists(select 1 from public.support_files f where f.report_id=r.id)
    and (r.deleted_at is not null or r.created_at < now()-interval '180 days'
    or (r.status in ('resolved','closed') and r.updated_at < now()-interval '90 days'))`;
  await db()`delete from public.support_audit where happened_at < now()-interval '180 days'`;
  await db()`delete from public.support_rate where window_start < ${Math.floor(Date.now() / 60000) - 2880}`;
  await db()`delete from public.support_sessions where expires_at<now()`;
  return response({ cleaned: expired.length });
}

const loginInput = z
  .object({ email: z.string().trim().max(160), password: z.string().min(1).max(128) })
  .strict();
const loginEmail = z.email();
async function signIn(request: Request) {
  requireOrigin(request);
  await limitRoute(request, "login");
  const respondAfter = performance.now() + randomInt(350, 501);
  try {
    const { email, password } = await readJson(request, loginInput, 2000);
    const normalized = email.toLowerCase();
    await rate(fingerprint("login-account:" + normalized), 15, 8);
    if (!loginEmail.safeParse(normalized).success) throw new Fault("credentials", 401);
    await login(normalized, password);
    return response({ success: true });
  } catch (error) {
    if (!(error instanceof Fault) || (error.status !== 400 && error.code !== "credentials"))
      throw error;
    await delay(Math.max(0, respondAfter - performance.now()));
    return response({ error: "credentials" }, 401);
  }
}

export async function handle(request: Request, path: string[]) {
  try {
    const action = path.join("/"),
      verb = request.method;
    if (action === "support/reports" && verb === "POST") return await report(request);
    if (action === "support/diagnostics" && verb === "POST") return await diagnostic(request);
    if (
      path[0] === "support" &&
      path[1] === "reports" &&
      path[3] === "complete" &&
      path.length === 4 &&
      verb === "POST"
    )
      return await finishUpload(request, readReportId(path[2]));
    if (action === "maintenance" && verb === "GET") return await maintain(request);
    if (path[0] === "fixture" && path.length === 2) return await fixtureAccess(request, path[1]);
    if (action === "admin/login" && verb === "POST") return await signIn(request);
    if (path[0] !== "admin") throw new Fault("not_found", 404);
    if (verb !== "GET") requireOrigin(request);
    if (action === "admin/logout" && verb === "POST") {
      await limitRoute(request, "logout");
      await logout();
      return response({ success: true });
    }
    await limitRoute(
      request,
      path[1] === "files" ? "attachmentRead" : verb === "GET" ? "teamRead" : "teamWrite",
    );
    if (action === "admin/reports" && verb === "GET") {
      await admin("reports_read");
      return await list(request);
    }
    if (path[1] === "reports" && path.length === 3) {
      const id = readReportId(path[2]);
      if (verb === "GET") {
        await admin("reports_read");
        return await detail(id);
      }
      if (verb === "PATCH")
        return await changeStatus(request, (await admin("reports_triage")).id, id);
      if (verb === "DELETE") return await deleteReport(id, (await admin("reports_delete")).id);
    }
    if (path[1] === "files" && path.length === 3 && verb === "GET")
      return await getAttachment(readReportId(path[2]), (await admin("reports_read")).id);
    if (action === "admin/patches" && verb === "POST")
      return await publishNote(request, (await admin("patches_publish")).id);
    throw new Fault("not_found", 404);
  } catch (error) {
    return failure(error);
  }
}
