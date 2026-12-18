import { readFile, readdir } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { postgresTls } from "../src/server/postgres-tls.mjs";

const {
  DATABASE_URL,
  POSTGRES_URL,
  POSTGRES_URL_NON_POOLING,
  SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_SECRET_KEY,
} = process.env;
const connection = POSTGRES_URL_NON_POOLING ?? DATABASE_URL ?? POSTGRES_URL;
const url = SUPABASE_URL ?? NEXT_PUBLIC_SUPABASE_URL;
const key = SUPABASE_SERVICE_ROLE_KEY ?? SUPABASE_SECRET_KEY;
if (!connection || !url?.startsWith("https://") || !key)
  throw new Error("Configure the database and Storage credentials first.");
const sql = postgres(connection, { ssl: postgresTls(connection), max: 1, prepare: false });
try {
  const path = new URL("../supabase/migrations/", import.meta.url);
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(148200335)`;
    await tx`create schema if not exists tlt_internal`;
    await tx`create table if not exists tlt_internal.migrations (name text primary key, applied_at timestamptz not null default now())`;
    const applied = new Set(
      (await tx`select name from tlt_internal.migrations`).map((row) => row.name),
    );
    for (const name of (await readdir(path)).filter((name) => /^\d+_.+\.sql$/.test(name)).sort()) {
      if (applied.has(name)) continue;
      await tx.unsafe(await readFile(new URL(name, path), "utf8"));
      await tx`insert into tlt_internal.migrations(name) values(${name})`;
      console.log("Applied migration", name);
    }
  });
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const name = "support-media";
  const options = {
    public: false,
    fileSizeLimit: 25_000_000,
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "video/mp4", "video/webm"],
  };
  const existing = await client.storage.getBucket(name);
  const change = await (existing.data
    ? client.storage.updateBucket(name, options)
    : client.storage.createBucket(name, options));
  if (change.error) throw new Error("Storage configuration failed: " + change.error.message);
  console.log("Private attachment bucket configured.");
} finally {
  await sql.end();
}
