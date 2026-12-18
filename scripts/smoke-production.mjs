import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { postgresTls } from "../src/server/postgres-tls.mjs";

const {
  SITE_ORIGIN: origin,
  TLT_OWNER_CREDENTIAL: credential,
  DATABASE_URL,
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
} = process.env;
if (
  !origin?.startsWith("https://") ||
  !credential ||
  !DATABASE_URL ||
  !SUPABASE_URL ||
  !SUPABASE_SERVICE_ROLE_KEY
)
  throw new Error(
    "Load the production environment and set TLT_OWNER_CREDENTIAL to a private credential file.",
  );
const [adminEmail, adminPassword] = (await readFile(credential, "utf8")).trim().split(/\r?\n/);
const browser = await chromium.launch();
const team = await browser.newPage({ baseURL: origin });
const visitor = await browser.newPage({ baseURL: origin });
const contributor = await browser.newPage({ baseURL: origin });
const sql = postgres(DATABASE_URL, { ssl: postgresTls(DATABASE_URL), max: 1, prepare: false });
const auth = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).auth.admin;
const write = { origin };
const time = randomUUID().slice(0, 8);
const title = "QA attachment and team access " + time;
const collaboratorEmail = "tlt-production-qa-" + time + "@example.com";
const collaboratorPassword = randomUUID() + randomUUID().slice(0, 16);
let reportId;
const createdAccounts = new Map();
const nativeReports = [];

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function login(page, email, password) {
  await page.goto("/en/admin");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Reports" }).waitFor();
}

async function inviteCollaborator(email, mode, page, password) {
  await team.getByLabel("Collaborator email").fill(email);
  await team.getByLabel("Account type").selectOption(mode);
  const createInvitation = team.waitForResponse(
    (reply) =>
      new URL(reply.url()).pathname === "/api/admin/collaborators" &&
      reply.request().method() === "POST",
  );
  await team.getByRole("button", { name: "Create invitation" }).click();
  const result = await createInvitation;
  assert.equal(result.status(), 201);
  const { id } = await result.json();
  createdAccounts.set(id, email);
  const invitation = await team.getByLabel("Invitation link").inputValue();
  await page.goto(invitation);
  await page.getByLabel("Choose your password").fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Activate access" }).click();
  await page.getByRole("link", { name: "Open team access" }).waitFor();
  return { id, invitation };
}

try {
  const image = await visitor.goto("/en").then(() => visitor.screenshot({ type: "png" }));
  const video = await readFile(new URL("../public/media/trailer.mp4", import.meta.url));
  assert.ok(video.length > 4_500_000);
  await visitor.goto("/en/support");
  await visitor.getByLabel("Report title").fill(title);
  await visitor
    .getByLabel("What happened?")
    .fill("Synthetic validation of the official support form and attachment delivery.");
  await visitor.getByLabel("Preferred contact").selectOption("discord");
  await visitor.getByLabel("Username").fill("tlt.qa");
  await visitor.getByLabel("Attachments").setInputFiles([
    { name: "site-screenshot.png", mimeType: "image/png", buffer: image },
    { name: "test-trailer.mp4", mimeType: "video/mp4", buffer: video },
  ]);
  await visitor.getByRole("checkbox").check();
  await visitor.getByRole("button", { name: "Send report" }).click();
  reportId = await visitor.locator("code.receipt").innerText({ timeout: 45_000 });
  assert.match(reportId, /^[a-f0-9-]{36}$/);
  assert.equal(
    await visitor.getByText(/could not be attached/).count(),
    0,
    "Supabase must verify both attachments",
  );
  assert.equal((await visitor.request.get("/api/admin/reports/" + reportId)).status(), 401);
  await login(team, adminEmail, adminPassword);
  await team.getByRole("button", { name: new RegExp(title) }).click();
  const detail = team.getByRole("region", { name: "Report details" });
  await detail.getByText(/tlt\.qa/).waitFor();
  const expected = new Set([hash(image), hash(video)]);
  const attachments = await detail.getByRole("link", { name: /Download attachment/ }).all();
  assert.equal(attachments.length, 2);
  for (const attachment of attachments) {
    const href = await attachment.getAttribute("href");
    assert.equal((await visitor.request.get(href)).status(), 401);
    const file = await team.request.get(href);
    assert.equal(file.status(), 200);
    assert.match(file.headers()["content-disposition"], /attachment/);
    assert.ok(
      expected.delete(hash(await file.body())),
      "Downloaded file matches the bytes uploaded",
    );
  }
  assert.equal(expected.size, 0);
  await detail.getByLabel("Change status").selectOption("resolved");
  await team.getByRole("button", { name: new RegExp(title + ".*Resolved") }).waitFor();
  console.log(
    "Production: browser submitted a PNG and MP4, anonymous access was denied, staff downloaded identical files and resolved the report.",
  );

  await team.getByText("Collaborators", { exact: true }).click();
  const { id: collaboratorId, invitation } = await inviteCollaborator(
    collaboratorEmail,
    "permanent",
    contributor,
    collaboratorPassword,
  );
  const replay = await contributor.request.post("/api/admin/activate", {
    headers: write,
    data: { invite: new URL(invitation).hash.slice(1), password: collaboratorPassword },
  });
  assert.equal(replay.status(), 400);
  await login(contributor, collaboratorEmail, collaboratorPassword);
  assert.equal((await contributor.request.get("/api/admin/reports")).status(), 200);
  assert.equal((await contributor.request.get("/api/admin/collaborators")).status(), 403);
  assert.equal(
    (
      await contributor.request.patch("/api/admin/reports/" + reportId, {
        headers: write,
        data: { status: "closed" },
      })
    ).status(),
    403,
  );
  assert.equal(
    (
      await contributor.request.delete("/api/admin/reports/" + reportId, { headers: write })
    ).status(),
    403,
  );
  const member = team.getByRole("form", { name: collaboratorEmail });
  await member.getByLabel("Change report status").check();
  const permissionSave = team.waitForResponse(
    (reply) => new URL(reply.url()).pathname === "/api/admin/collaborators/" + collaboratorId,
  );
  await member.getByRole("button", { name: "Save permissions" }).click();
  assert.equal((await permissionSave).status(), 200);
  assert.equal(
    (
      await contributor.request.patch("/api/admin/reports/" + reportId, {
        headers: write,
        data: { status: "closed" },
      })
    ).status(),
    200,
  );
  await contributor.getByRole("button", { name: "Sign out" }).click();
  await contributor.getByRole("button", { name: "Sign in" }).waitFor();
  await login(contributor, collaboratorEmail, collaboratorPassword);
  await member.getByLabel("Active access").uncheck();
  await member.getByRole("button", { name: "Save permissions" }).click();
  await member.getByText("Suspended", { exact: true }).waitFor();
  assert.equal((await contributor.request.get("/api/admin/reports")).status(), 401);
  console.log(
    "Production: a permanent account could sign in again. Its invitation worked once, permissions changed live and suspension revoked access.",
  );

  const singleEmail = "tlt-production-qa-single-" + time + "@example.com";
  const singlePassword = randomUUID() + randomUUID().slice(0, 16);
  const singleFirst = await browser.newPage({ baseURL: origin });
  const singleSecond = await browser.newPage({ baseURL: origin });
  const { id: singleId } = await inviteCollaborator(
    singleEmail,
    "single_session",
    singleFirst,
    singlePassword,
  );
  const attempts = [singleFirst, singleSecond];
  const responses = await Promise.all(
    attempts.map((page) =>
      page.request.post("/api/admin/login", {
        headers: write,
        data: { email: singleEmail, password: singlePassword },
      }),
    ),
  );
  assert.deepEqual(responses.map((result) => result.status()).sort(), [200, 401]);
  const accepted = attempts[responses.findIndex((result) => result.ok())];
  assert.equal(
    (await (await accepted.request.get("/api/admin/me")).json()).accessMode,
    "single_session",
  );
  assert.equal((await accepted.request.get("/api/admin/reports")).status(), 200);
  const [expiry] = await sql`select extract(epoch from s.expires_at-a.single_used_at) as seconds
    from public.support_sessions s join public.support_admins a using(user_id) where user_id=${singleId}`;
  assert.ok(Number(expiry.seconds) > 0 && Number(expiry.seconds) <= 3600);
  await sql`update public.support_sessions s set expires_at=now()-interval '1 second'
    from public.support_admins a where s.user_id=a.user_id and a.user_id=${singleId} and lower(a.email)=${singleEmail}`;
  assert.equal((await accepted.request.get("/api/admin/reports")).status(), 401);
  const retry = await accepted.request.post("/api/admin/login", {
    headers: write,
    data: { email: singleEmail, password: singlePassword },
  });
  assert.equal(retry.status(), 401);
  assert.equal((await retry.json()).error, "credentials");
  for (const email of ["invalid-email", collaboratorEmail, "qa-missing-" + time + "@example.com"]) {
    const result = await visitor.request.post("/api/admin/login", {
      headers: write,
      data: { email, password: "a wrong smoke-test password" },
    });
    assert.equal(result.status(), 401);
    assert.deepEqual(await result.json(), { error: "credentials" });
  }
  console.log(
    "Production: malformed, existing and unknown account emails returned the same HTTP status and error.",
  );
  console.log(
    "Production: competing logins created exactly one session, and the exhausted account could not return after expiry.",
  );

  for (const diagnostic of [
    { component: "game", code: "GAME_RUNTIME_EXCEPTION", gameVersion: "1.0.4" },
    { component: "launcher", code: "LAUNCHER_OPERATION_ERROR", launcherVersion: "1.1.22" },
  ]) {
    const eventId = randomUUID();
    nativeReports.push(eventId);
    const sent = await visitor.request.post("/api/support/diagnostics", {
      data: { ...diagnostic, locale: "pt-br", eventId },
    });
    assert.equal(sent.status(), 201);
    const fetched = await team.request.get("/api/admin/reports/" + eventId);
    assert.equal(fetched.status(), 200);
    assert.match(JSON.stringify(await fetched.json()), new RegExp(diagnostic.code));
  }
  console.log("Production: game and launcher diagnostic events reached the support panel.");
} finally {
  if (reportId) {
    if (!(await team.request.get("/api/admin/me")).ok())
      await login(team, adminEmail, adminPassword);
    const deleted = await team.request.delete("/api/admin/reports/" + reportId, { headers: write });
    assert.ok(deleted.ok(), "Production synthetic report cleanup");
  }
  for (const id of nativeReports) {
    await sql`delete from public.support_reports where id=${id} and kind='diagnostic'`;
  }
  for (const [id, email] of createdAccounts) {
    await sql`delete from public.support_admins where user_id=${id} and email=${email} and not is_owner`;
    const result = await auth.deleteUser(id);
    assert.equal(result.error, null);
  }
  await sql.end();
  await browser.close();
}
