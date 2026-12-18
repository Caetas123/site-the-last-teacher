import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const db = await PGlite.create();
const storage = await mkdtemp(join(tmpdir(), "tlt-site-e2e-"));
const migrations = new URL("../supabase/migrations/", import.meta.url);
for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
  await db.exec(await readFile(new URL(file, migrations), "utf8"));
}
await db.exec("create table tlt_qa_auth(user_id uuid primary key, password_hash text not null)");
await db.query("insert into public.support_admins(user_id,email,is_owner) values($1,$2,true)", [
  "6b5b55a4-9b4c-4420-a799-cc0bf7520001",
  "qa@example.test",
]);
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 3 });
await socket.start();
const address = socket
  .getServerConn()
  .replace(/^postgres(ql)?:\/\//, "")
  .split("/")[0];
const env = {
  ...process.env,
  VERCEL: "",
  NEXT_TELEMETRY_DISABLED: "1",
  TLT_QA: "1",
  TLT_QA_STORAGE: storage,
  TLT_QA_PASSWORD: "test-credential-for-local-qa",
  DATABASE_URL: "postgres://postgres:postgres@" + address + "/postgres",
  SUPPORT_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  SUPPORT_HMAC_KEY: randomBytes(32).toString("hex"),
  CRON_SECRET: "local-e2e-cron",
  SITE_ORIGIN: "http://127.0.0.1:3090",
};
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3090"],
  { env, stdio: "inherit" },
);
let closing = false;
async function close(code) {
  if (closing) return;
  closing = true;
  child.kill();
  await socket.stop();
  await db.close();
  if (!storage.startsWith(join(tmpdir(), "tlt-site-e2e-")))
    throw new Error("Unexpected QA storage path.");
  await rm(storage, { recursive: true, force: true });
  process.exit(code);
}
process.on("SIGINT", () => void close(0));
process.on("SIGTERM", () => void close(0));
child.on("exit", (code) => void close(code ?? 0));
