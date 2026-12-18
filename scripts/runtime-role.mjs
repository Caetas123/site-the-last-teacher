import assert from "node:assert/strict";
import postgres from "postgres";
import { postgresTls } from "../src/server/postgres-tls.mjs";

const { DATABASE_URL: ownerUrl, TLT_RUNTIME_DB_PASSWORD: password } = process.env;
if (!ownerUrl || !password || !/^[A-Za-z0-9_-]{43}$/.test(password)) {
  throw new Error("Load the owner DATABASE_URL and a 32-byte base64url runtime password.");
}
const role = "tlt_site_runtime";
const options = (url) => ({ ssl: postgresTls(url), max: 1, prepare: false, connect_timeout: 8 });
const appUrl = new URL(ownerUrl);
const tenant = appUrl.username.split(".")[1];
appUrl.username = tenant ? `${role}.${tenant}` : role;
appUrl.password = password;
const owner = postgres(ownerUrl, options(ownerUrl));
try {
  await owner.unsafe(`alter role ${role} login password '${password}'`);
} finally {
  await owner.end();
}
const app = postgres(appUrl.href, options(appUrl.href));
try {
  const [permissions] = await app`
    select current_user as name, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls,
      has_schema_privilege(current_user, 'public', 'CREATE') as can_create,
      coalesce((
        select has_table_privilege(current_user, c.oid, 'SELECT')
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='auth' and c.relname='users'
      ),false) as can_read_auth_users,
      has_table_privilege(current_user, 'public.support_admins', 'DELETE') as can_remove_accounts
    from pg_roles where rolname=current_user
  `;
  assert.equal(permissions.name, role);
  for (const [capability, value] of Object.entries(permissions)) {
    if (capability !== "name") assert.equal(value, false, capability);
  }
  await app`select id from public.support_reports limit 1`;
  console.log("The website role can read support records without database owner privileges.");
} finally {
  await app.end();
}
