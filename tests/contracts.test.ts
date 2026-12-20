import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chooseLocale } from "../src/lib/i18n";
import {
  diagnosticSchema,
  limits,
  reportSchema,
  sitePatchSchema,
  type MediaType,
} from "../src/lib/contracts";
import { decrypt, encrypt, fingerprint } from "../src/server/crypto";
import { matchesMedia, mediaSampleSize } from "../src/server/media-signature";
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
test("requires consent and accepts all four optional contact channels", () => {
  assert.equal(reportSchema.safeParse(report).success, true);
  for (const contact of [
    { via: "email", value: "player@example.com" },
    { via: "discord", value: "player.test" },
    { via: "telegram", value: "@player" },
    { via: "whatsapp", value: "+1 (202) 555-0188" },
  ])
    assert.equal(reportSchema.safeParse({ ...report, contact }).success, true);
  assert.equal(reportSchema.safeParse({ ...report, consent: false }).success, false);
  assert.equal(
    reportSchema.safeParse({ ...report, contact: { via: "telegram", value: "test" } }).success,
    false,
  );
  assert.equal(reportSchema.safeParse({ ...report, website: "spam" }).success, false);
  assert.deepEqual(
    reportSchema.parse({ ...report, contact: { via: "whatsapp", value: "+1 (202) 555-0188" } })
      .contact,
    { via: "whatsapp", value: "+12025550188" },
  );
  for (const value of [
    "202 555 0188",
    "+0123456789",
    "+1 123",
    "+1234567890123456",
    "+12025550188abc",
  ]) {
    assert.equal(
      reportSchema.safeParse({ ...report, contact: { via: "whatsapp", value } }).success,
      false,
    );
  }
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
test("matches real binary samples for all five supported formats and rejects mismatches", async () => {
  const samples: [MediaType, string][] = [
    ["image/png", "../public/media/trailer-poster.png"],
    ["image/jpeg", "./fixtures/solid.jpg"],
    ["image/webp", "../public/media/hero-fighters.webp"],
    ["video/mp4", "../public/media/trailer.mp4"],
    ["video/webm", "./fixtures/solid.webm"],
  ];
  for (const [type, path] of samples) {
    const file = await readFile(new URL(path, import.meta.url));
    const sample = file.subarray(0, mediaSampleSize);
    for (const [claimed] of samples)
      assert.equal(
        await matchesMedia(sample, claimed, file.length),
        claimed === type,
        type + " / " + claimed,
      );
    assert.equal(await matchesMedia(file.subarray(0, 4), type, 4), false);
    const text = Buffer.from("A plain text file, selected by mistake.");
    assert.equal(await matchesMedia(text, type, text.length), false);
  }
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
