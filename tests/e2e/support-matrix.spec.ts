import { readFile } from "node:fs/promises";
import { test, expect, type APIRequestContext } from "@playwright/test";

const origin = "http://127.0.0.1:3090";
const password = "A synthetic collaborator credential";
const permissions = ["reports_read", "reports_triage", "reports_delete", "patches_publish"];
const filePath = (id: string) => "/api/admin/files/" + id;
const reportPath = (id: string) => "/api/admin/reports/" + id;
const write = { origin };
const baseReport = {
  title: "Isolated QA report",
  description: "A synthetic description for validating the support workflow.",
  kind: "bug",
  component: "game",
  locale: "pt-br",
  consent: true,
};

async function createReport(client: APIRequestContext, data: object = {}, qaClient?: string) {
  const result = await client.post("/api/support/reports", {
    headers: qaClient ? { "x-tlt-qa-client": qaClient } : undefined,
    data: { ...baseReport, ...data },
  });
  expect(result.status()).toBe(201);
  return (await result.json()) as {
    id: string;
    proof: string;
    uploads: { id: string; url: string }[];
  };
}

async function signInOwner(client: APIRequestContext) {
  expect(
    (
      await client.post("/api/admin/login", {
        data: { email: "qa-matrix-owner@example.test", password: "An isolated owner credential" },
      })
    ).status(),
  ).toBe(200);
}

test("validates partial uploads, compares stored bytes and hides attachments of deleted reports", async ({
  playwright,
}) => {
  const client = await playwright.request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { ...write, "x-tlt-qa-client": "192.0.2.89" },
  });
  try {
    await signInOwner(client);
    const png = await readFile(new URL("../../public/media/trailer-poster.png", import.meta.url));
    const txt = Buffer.from("A harmless plain text file selected for a format check.");
    const clip = await readFile(new URL("../fixtures/solid.webm", import.meta.url));
    const report = await createReport(client, {
      files: [
        { type: "image/png", size: png.length },
        { type: "image/jpeg", size: txt.length },
        { type: "video/webm", size: clip.length },
      ],
    });
    const [image, mismatch, later] = report.uploads;
    const complete = () =>
      client.post(`/api/support/reports/${report.id}/complete`, { data: { proof: report.proof } });
    for (const [file, bytes] of [
      [image, png],
      [mismatch, txt],
    ] as const)
      expect((await client.put(file.url, { data: bytes })).status()).toBe(204);
    expect(await (await complete()).json()).toMatchObject({
      verified: [image.id],
      pending: 1,
      rejected: 1,
    });
    expect((await client.get(filePath(mismatch.id))).status()).toBe(404);
    expect((await client.get(filePath(later.id))).status()).toBe(404);
    expect((await client.put(later.url, { data: clip })).status()).toBe(204);
    const finished = await complete();
    expect(await finished.json()).toMatchObject({ pending: 0, rejected: 1 });
    expect((await complete()).status()).toBe(403);
    for (const [file, bytes] of [
      [image, png],
      [later, clip],
    ] as const) {
      const response = await client.get(filePath(file.id));
      expect(response.status()).toBe(200);
      expect(response.headers()["content-disposition"]).toContain("attachment");
      expect((await response.body()).equals(bytes)).toBe(true);
    }
    const detail = await (await client.get(reportPath(report.id))).json();
    expect(detail.files).toContainEqual(
      expect.objectContaining({ id: mismatch.id, ready: false, rejected: true }),
    );
    expect((await client.delete(reportPath(report.id))).status()).toBe(200);
    expect((await client.get(reportPath(report.id))).status()).toBe(404);
    expect((await client.get(filePath(image.id))).status()).toBe(404);
    expect(
      (await client.patch(reportPath(report.id), { data: { status: "closed" } })).status(),
    ).toBe(404);
    expect((await (await client.get("/api/admin/reports")).json()).rows).not.toContainEqual(
      expect.objectContaining({ id: report.id }),
    );
    const sizeMismatch = await createReport(client, {
      files: [{ type: "image/png", size: png.length + 1 }],
    });
    expect((await client.put(sizeMismatch.uploads[0].url, { data: png })).status()).toBe(204);
    const rejected = await client.post(`/api/support/reports/${sizeMismatch.id}/complete`, {
      data: { proof: sizeMismatch.proof },
    });
    expect(await rejected.json()).toMatchObject({ verified: [], pending: 0, rejected: 1 });
  } finally {
    await client.dispose();
  }
});

test("accepts both report types for each product and applies status and product filters", async ({
  playwright,
}) => {
  const client = await playwright.request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { ...write, "x-tlt-qa-client": "192.0.2.90" },
  });
  try {
    await signInOwner(client);
    const cases = [
      ["bug", "game", { via: "email", value: "player@example.test" }],
      ["bug", "launcher", { via: "discord", value: "player.test" }],
      ["bug", "site", { via: "telegram", value: "@player" }],
      ["suggestion", "game", { via: "whatsapp", value: "+12025550188" }],
      ["suggestion", "launcher", undefined],
      ["suggestion", "site", undefined],
    ] as const;
    const statuses = ["in_progress", "resolved", "closed", "new"] as const;
    for (const [index, [kind, component, contact]] of cases.entries()) {
      const title = `QA ${kind} ${component}`;
      const result = await createReport(client, { kind, component, title, contact });
      for (const status of index === 0 ? statuses : [statuses[index % statuses.length]]) {
        const changed = await client.patch(reportPath(result.id), { data: { status } });
        expect(changed.status()).toBe(200);
        const matching = await client.get(
          `/api/admin/reports?component=${component}&status=${status}`,
        );
        expect((await matching.json()).rows).toContainEqual(
          expect.objectContaining({ id: result.id, kind, component, status, detail: { title } }),
        );
      }
      const different = component === "game" ? "site" : "game";
      expect(
        (await (await client.get("/api/admin/reports?component=" + different)).json()).rows,
      ).not.toContainEqual(expect.objectContaining({ id: result.id }));
      const report = (await (await client.get(reportPath(result.id))).json()).report;
      expect(report.detail.contact).toEqual(contact);
    }
  } finally {
    await client.dispose();
  }
});

test("cleans up deleted report files after their upload grants have expired", async ({
  request,
}) => {
  const response = await request.get("/api/maintenance", {
    headers: { authorization: "Bearer local-e2e-cron", "x-tlt-qa-client": "192.0.2.95" },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ cleaned: 1 });
  const repeated = await request.get("/api/maintenance", {
    headers: { authorization: "Bearer local-e2e-cron", "x-tlt-qa-client": "192.0.2.95" },
  });
  expect(repeated.status()).toBe(200);
  expect(await repeated.json()).toEqual({ cleaned: 0 });
});

test("handles collaborator invitation validation, expiration, renewal, and owner-only access", async ({
  playwright,
}) => {
  const owner = await playwright.request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { ...write, "x-tlt-qa-client": "192.0.2.93" },
  });
  const member = await playwright.request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { ...write, "x-tlt-qa-client": "192.0.2.94" },
  });
  const collection = "/api/admin/collaborators";
  const invitation = { email: "qa-invitation@example.test", permissions: ["reports_read"] };
  const activation = (invite: string, credential = password) =>
    member.post("/api/admin/activate", { data: { invite, password: credential } });
  try {
    await signInOwner(owner);
    expect((await member.post(collection, { data: invitation })).status()).toBe(401);
    for (const invalid of [
      { email: "invalid" },
      { permissions: [] },
      { permissions: ["owner"] },
      { accessMode: "unknown" },
    ])
      expect((await owner.post(collection, { data: { ...invitation, ...invalid } })).status()).toBe(
        400,
      );
    const created = await owner.post(collection, { data: invitation });
    expect(created.status()).toBe(201);
    const { invite, id } = await created.json();
    const path = collection + "/" + id;
    expect(
      (
        await owner.post(collection, {
          data: { ...invitation, email: invitation.email.toUpperCase() },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await member.post("/api/admin/login", {
          data: { email: invitation.email, password },
        })
      ).status(),
    ).toBe(401);
    expect((await activation("expired-invitation-fixture".padEnd(43, "0"))).status()).toBe(400);
    expect((await activation(invite, "short")).status()).toBe(400);
    const access = { action: "access", permissions: invitation.permissions };
    expect((await owner.patch(path, { data: { ...access, active: false } })).status()).toBe(200);
    expect((await activation(invite)).status()).toBe(400);
    expect((await owner.patch(path, { data: { action: "invite" } })).status()).toBe(404);
    expect((await owner.patch(path, { data: { ...access, active: true } })).status()).toBe(200);
    const renewed = await owner.patch(path, { data: { action: "invite" } });
    expect(renewed.status()).toBe(200);
    const next = (await renewed.json()).invite;
    expect(next).not.toBe(invite);
    expect((await activation(invite)).status()).toBe(400);
    expect((await activation(next)).status()).toBe(200);
    expect((await activation(next)).status()).toBe(400);
    expect((await owner.patch(path, { data: { action: "invite" } })).status()).toBe(404);
    expect(
      (
        await member.post("/api/admin/login", {
          data: { email: invitation.email, password },
        })
      ).status(),
    ).toBe(200);
    expect((await member.post(collection, { data: invitation })).status()).toBe(403);
    expect((await member.patch(path, { data: { ...access, active: true } })).status()).toBe(403);
    expect(
      (
        await owner.patch(collection + "/6b5b55a4-9b4c-4420-a799-cc0bf7520003", {
          data: { ...access, active: false },
        })
      ).status(),
    ).toBe(404);
    expect((await owner.get("/api/admin/me")).status()).toBe(200);
  } finally {
    await member.dispose();
    await owner.dispose();
  }
});

for (const [mode, group] of [
  ["permanent", 0],
  ["single_session", 1],
] as const) {
  test(`enforces all 15 nonempty permission combinations for ${mode}`, async ({ playwright }) => {
    test.setTimeout(90_000);
    const owner = await playwright.request.newContext({
      baseURL: origin,
      extraHTTPHeaders: { ...write, "x-tlt-qa-client": `192.0.2.${91 + group}` },
    });
    try {
      await signInOwner(owner);
      const jpeg = await readFile(new URL("../fixtures/solid.jpg", import.meta.url));
      const report = await createReport(owner, {
        files: [{ type: "image/jpeg", size: jpeg.length }],
      });
      const [attachment] = report.uploads;
      expect((await owner.put(attachment.url, { data: jpeg })).status()).toBe(204);
      const completed = await owner.post(`/api/support/reports/${report.id}/complete`, {
        data: { proof: report.proof },
      });
      expect(await completed.json()).toMatchObject({ verified: [attachment.id] });
      for (let bits = 1; bits < 16; bits++) {
        const selected = permissions.filter((_, index) => bits & (1 << index));
        await test.step(selected.join(", "), async () => {
          const ip = "192.0.2." + (101 + 16 * group + bits);
          const actor = await playwright.request.newContext({
            baseURL: origin,
            extraHTTPHeaders: { ...write, "x-tlt-qa-client": ip },
          });
          try {
            const email = `qa-${mode}-${bits}@example.test`;
            const created = await owner.post("/api/admin/collaborators", {
              headers: { "x-tlt-qa-client": ip },
              data: { email, accessMode: mode, permissions: selected },
            });
            expect(created.status()).toBe(201);
            const { invite } = await created.json();
            expect(
              (await actor.post("/api/admin/activate", { data: { invite, password } })).status(),
            ).toBe(200);
            expect(
              (await actor.post("/api/admin/login", { data: { email, password } })).status(),
            ).toBe(200);
            const normalized = permissions.filter(
              (entry, index) => selected.includes(entry) || (index === 0 && Boolean(bits & 6)),
            );
            expect(await (await actor.get("/api/admin/me")).json()).toMatchObject({
              isOwner: false,
              accessMode: mode,
              permissions: normalized,
            });
            const readStatus = normalized.includes("reports_read") ? 200 : 403;
            expect((await actor.get("/api/admin/reports")).status()).toBe(readStatus);
            expect((await actor.get(reportPath(report.id))).status()).toBe(readStatus);
            expect((await actor.get(filePath(attachment.id))).status()).toBe(readStatus);
            expect((await actor.get("/api/admin/collaborators")).status()).toBe(403);
            expect(
              (
                await actor.patch(reportPath(report.id), { data: { status: "in_progress" } })
              ).status(),
            ).toBe(bits & 2 ? 200 : 403);
            expect(
              (
                await actor.post("/api/admin/patches", {
                  data: {
                    version: `900.${group}.${bits}`,
                    pt: ["Nota sintética"],
                    en: ["Synthetic note"],
                  },
                })
              ).status(),
            ).toBe(bits & 8 ? 201 : 403);
            const deletion = bits & 4 ? await createReport(owner, {}, ip) : report;
            expect((await actor.delete(reportPath(deletion.id))).status()).toBe(
              bits & 4 ? 200 : 403,
            );
          } finally {
            await actor.dispose();
          }
        });
      }
    } finally {
      await owner.dispose();
    }
  });
}
