import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { chooseLocale } from "../src/lib/i18n";
import { diagnosticSchema, limits, reportSchema, sitePatchSchema } from "../src/lib/contracts";
import { decrypt, encrypt, fingerprint } from "../src/server/crypto";
import { matchesMedia } from "../src/server/media-signature";
import { toPatches, type Release } from "../src/features/changelog/release-notes";

const report = {
  kind: "bug",
  component: "game",
  locale: "pt-br",
  title: "Tela travada",
  description: "A partida fica congelada.",
  consent: true,
};
test("selects Brazilian Portuguese by region and respects language preference", () => {
  for (const region of ["br", "PT"]) assert.equal(chooseLocale(region), "pt-br");
  assert.equal(chooseLocale("US"), "en");
  assert.equal(chooseLocale(null), "en");
  assert.equal(chooseLocale("BR", "en"), "en");
});
test("requires consent and accepts all three optional contact channels", () => {
  assert.equal(reportSchema.safeParse(report).success, true);
  for (const contact of [
    { via: "email", value: "player@example.com" },
    { via: "discord", value: "player.test" },
    { via: "telegram", value: "@player" },
  ])
    assert.equal(reportSchema.safeParse({ ...report, contact }).success, true);
  assert.equal(reportSchema.safeParse({ ...report, consent: false }).success, false);
  assert.equal(
    reportSchema.safeParse({ ...report, contact: { via: "telegram", value: "test" } }).success,
    false,
  );
  assert.equal(reportSchema.safeParse({ ...report, website: "spam" }).success, false);
});
test("enforces upload limits by type, size and total", () => {
  const png = { type: "image/png", size: limits.image },
    mp4 = { type: "video/mp4", size: limits.video };
  assert.equal(
    reportSchema.safeParse({
      ...report,
      files: [png, png, { ...mp4, size: limits.total - 2 * png.size }],
    }).success,
    true,
  );
  for (const files of [
    [png, mp4],
    [png, png, png],
    [{ ...png, size: limits.image + 1 }],
    [{ type: "image/svg+xml", size: 20 }],
  ])
    assert.equal(reportSchema.safeParse({ ...report, files }).success, false);
});
test("validates file signatures instead of trusting the file extension", () => {
  assert.equal(matchesMedia(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"), true);
  assert.equal(matchesMedia(Buffer.from("0000ftypisom0000"), "video/mp4"), true);
  assert.equal(matchesMedia(Buffer.from("0000ftypisom0000"), "image/png"), false);
  assert.equal(matchesMedia(Buffer.from("<svg><script/>"), "image/png"), false);
});
test("native diagnostics accept machine-safe fields and reject raw crash data", () => {
  const diagnostic = {
    eventId: randomUUID(),
    component: "game",
    locale: "en",
    code: "GAME_EXITED",
    nativeCode: "0xFFFFFFFF",
    gameVersion: "1.0.3",
    launcherVersion: "1.1.21",
  };
  assert.equal(diagnosticSchema.safeParse(diagnostic).success, true);
  assert.equal(
    diagnosticSchema.safeParse({ ...diagnostic, log: "C:/users/player" }).success,
    false,
  );
  assert.equal(diagnosticSchema.safeParse({ ...diagnostic, code: "UNRECOGNIZED" }).success, false);
  assert.equal(diagnosticSchema.safeParse({ ...diagnostic, component: "site" }).success, false);
});
test("encrypts report contents with an authenticated, per-report context", () => {
  process.env.SUPPORT_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.SUPPORT_HMAC_KEY = randomBytes(32).toString("hex");
  const id = randomUUID(),
    data = { contact: "player@example.com", description: "Application froze" };
  const value = encrypt(id, data);
  assert.equal(value.includes(data.contact), false);
  assert.notEqual(value, encrypt(id, data));
  assert.deepEqual(decrypt(id, value), data);
  assert.throws(() => decrypt(randomUUID(), value));
  assert.throws(() => decrypt(id, value.replace(/\.[^.]+$/, ".AAAA")));
  assert.equal(fingerprint("same IP"), fingerprint("same IP"));
});
test("requires matching bilingual patch items and sorts numerical versions without duplicates", () => {
  assert.equal(
    sitePatchSchema.safeParse({ version: "1.0.1", pt: ["Nova tela"], en: ["New screen"] }).success,
    true,
  );
  assert.equal(
    sitePatchSchema.safeParse({ version: "1.0.1", pt: ["Nova tela"], en: [] }).success,
    false,
  );
  const fixture: Release = {
    name: "Launcher 1.1.9",
    body: "## Português (Brasil)\n- Ação\n## English\n- Action",
    published_at: "2026-01-01",
    html_url: "https://github.com/Caetas123/site-the-last-teacher/releases",
    tag_name: "launcher-v1.1.9",
  };
  const notes = toPatches([
    fixture,
    fixture,
    { ...fixture, name: "Launcher 1.1.20" },
    { ...fixture, name: "Launcher 1.1.21", draft: true },
  ]);
  assert.deepEqual(
    notes.map((note) => note.version),
    ["1.1.20", "1.1.9"],
  );
  assert.deepEqual(notes[0].pt, ["Ação"]);
  assert.deepEqual(notes[0].en, ["Action"]);
});
