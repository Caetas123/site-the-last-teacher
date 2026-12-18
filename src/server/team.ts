import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  accessModeSchema,
  permissionSchema,
  type AccessMode,
  type Permission,
} from "@/features/admin/permissions";
import { fingerprint, token } from "./crypto";
import {
  admin,
  db,
  failure,
  Fault,
  qa,
  limitRoute,
  readJson,
  readReportId,
  requireOrigin,
  response,
  supabase,
  teamAccess,
} from "./infrastructure";

type Collaborator = {
  user_id: string;
  email: string;
  active: boolean;
  permissions: Permission[];
  pending: boolean;
  access_mode: AccessMode;
  single_session_used: boolean;
  single_session_active: boolean;
};
const invitationWindow = "48 hours";
const emailSchema = z
  .email()
  .max(160)
  .transform((email) => email.toLowerCase());
const activationSchema = z
  .object({
    invite: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    password: z
      .string()
      .min(14)
      .max(72)
      .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
  })
  .strict();
const invitationHash = (raw: string) => fingerprint("team-invite:" + raw);

export async function currentTeamAccess(request: Request) {
  try {
    await limitRoute(request, "teamRead");
    return response(teamAccess(await admin()));
  } catch (error) {
    return failure(error);
  }
}

export async function collaborators(request: Request) {
  try {
    if (request.method !== "GET") requireOrigin(request);
    await limitRoute(request, request.method === "GET" ? "teamRead" : "invitations");
    const owner = await admin("owner");
    if (request.method === "GET") {
      const rows = await db()<
        Collaborator[]
      >`select user_id,email,active,permissions,activation_hash is not null as pending,access_mode,
          single_used_at is not null as single_session_used,
          exists(select 1 from public.support_sessions s where s.user_id=a.user_id and s.expires_at>now()) as single_session_active
        from public.support_admins a where not is_owner order by created_at,user_id`;
      return response({ rows });
    }
    const { email, permissions, accessMode } = await readJson(
      request,
      z
        .object({
          email: emailSchema,
          permissions: permissionSchema,
          accessMode: accessModeSchema.default("permanent"),
        })
        .strict(),
      4000,
    );
    const raw = token();
    let id: string;
    if (qa()) id = randomUUID();
    else {
      const { data, error } = await supabase().auth.admin.createUser({
        email,
        password: token(),
        email_confirm: true,
      });
      if (error || !data.user) {
        if (error?.code === "email_exists" || error?.code === "user_already_exists")
          throw new Fault("email_exists", 409);
        throw new Fault("account_unavailable", 503);
      }
      id = data.user.id;
    }
    try {
      await db().begin(async (sql) => {
        const [row] =
          await sql`insert into public.support_admins(user_id,email,permissions,activation_hash,activation_expires,access_mode)
          values(${id},${email},${permissions},${invitationHash(raw)},now()+${invitationWindow}::interval,${accessMode})
          on conflict do nothing returning user_id`;
        if (!row) throw new Fault("email_exists", 409);
        await sql`insert into public.support_audit(actor,action,target) values(${owner.id},'invite',${id})`;
      });
    } catch (error) {
      if (!qa())
        await supabase()
          .auth.admin.deleteUser(id)
          .catch(() => {});
      throw error;
    }
    return response({ invite: raw, id }, 201);
  } catch (error) {
    return failure(error);
  }
}

export async function updateCollaborator(request: Request, parameter: string) {
  try {
    requireOrigin(request);
    await limitRoute(request, "teamWrite");
    const owner = await admin("owner");
    const id = readReportId(parameter);
    const data = await readJson(
      request,
      z.discriminatedUnion("action", [
        z
          .object({
            action: z.literal("access"),
            permissions: permissionSchema,
            active: z.boolean(),
          })
          .strict(),
        z.object({ action: z.literal("invite") }).strict(),
      ]),
      4000,
    );
    const raw = data.action === "invite" ? token() : null;
    await db().begin(async (sql) => {
      const [row] =
        data.action === "access"
          ? await sql`update public.support_admins
            set permissions=${data.permissions}, active=${data.active},
              single_session_fingerprint=case when ${data.active} then single_session_fingerprint end,
              single_session_expires_at=case when ${data.active} then single_session_expires_at end
            where user_id=${id} and not is_owner returning user_id`
          : await sql`update public.support_admins set activation_hash=${invitationHash(raw!)},activation_expires=now()+${invitationWindow}::interval
            where user_id=${id} and not is_owner and active and activation_hash is not null returning user_id`;
      if (!row) throw new Fault("not_found", 404);
      if (data.action === "access" && !data.active)
        await sql`delete from public.support_sessions where user_id=${id}`;
      await sql`insert into public.support_audit(actor,action,target) values(${owner.id},${"collaborator:" + data.action},${id})`;
    });
    return response(raw ? { invite: raw, id } : { id });
  } catch (error) {
    return failure(error);
  }
}

export async function activateCollaborator(request: Request) {
  try {
    requireOrigin(request);
    await limitRoute(request, "activation");
    const { invite, password } = await readJson(request, activationSchema, 2000);
    await db().begin(async (sql) => {
      const [account] = await sql<Array<{ user_id: string }>>`
        select user_id from public.support_admins where activation_hash=${invitationHash(invite)}
          and activation_expires>now() and active and not is_owner for update
      `;
      if (!account) throw new Fault("invalid_invite", 400);
      const id = account.user_id;
      if (qa()) {
        await sql`insert into tlt_qa_auth(user_id,password_hash) values(${id},${fingerprint("qa-auth:" + password)})`;
      } else {
        const { error } = await supabase().auth.admin.updateUserById(id, { password });
        if (error)
          throw new Fault(
            error.code === "weak_password" ? "weak_password" : "account_unavailable",
            error.code === "weak_password" ? 400 : 503,
          );
      }
      await sql`update public.support_admins set activation_hash=null,activation_expires=null where user_id=${id}`;
      await sql`insert into public.support_audit(actor,action,target) values(${id},'activate',${id})`;
    });
    return response({ success: true });
  } catch (error) {
    return failure(error);
  }
}
