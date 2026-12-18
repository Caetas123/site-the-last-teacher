import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import { postgresTls } from "../src/server/postgres-tls.mjs";

const {
  DATABASE_URL,
  POSTGRES_URL,
  SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_SECRET_KEY,
} = process.env;
const [email, output] = process.argv.slice(2);
const connection = DATABASE_URL ?? POSTGRES_URL,
  url = SUPABASE_URL ?? NEXT_PUBLIC_SUPABASE_URL,
  key = SUPABASE_SERVICE_ROLE_KEY ?? SUPABASE_SECRET_KEY;
if (!connection || !url?.startsWith("https://") || !key || !email?.includes("@") || !output)
  throw new Error(
    "Usage: npm run admin:create -- <team-email> <credential-file-outside-repository>",
  );
const destination = resolve(output);
const fromRepo = relative(process.cwd(), destination);
if (!isAbsolute(fromRepo) && !fromRepo.startsWith(".."))
  throw new Error("Store the credential outside this repository.");
const password = randomBytes(33).toString("base64url");
const auth = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  .auth.admin;
const sql = postgres(connection, { ssl: postgresTls(connection), max: 1, prepare: false });
let user;
try {
  const { data, error } = await auth.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error("Could not create the Supabase user.");
  user = data.user;
  await sql`insert into public.support_admins(user_id,email,is_owner) values(${user.id},${email.toLowerCase()},true)`;
  await writeFile(destination, `${email}\n${password}\n`, { flag: "wx", mode: 0o600 });
  console.log("Administrator created. Credential stored outside the repository.");
} catch (error) {
  if (user) {
    await sql`delete from public.support_admins where user_id=${user.id}`.catch(() => {});
    await auth.deleteUser(user.id);
  }
  throw error;
} finally {
  await sql.end();
}
