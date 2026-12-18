import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

const origin = "http://127.0.0.1:3090";
async function signIn(page: Page) {
  await page.goto("/en/admin");
  await page.getByLabel("E-mail").fill("qa@example.test");
  await page.getByLabel("Password").fill("test-credential-for-local-qa");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
}

test("regional redirects, preference, official download and mobile presentation", async ({
  page,
  request,
}) => {
  for (const [country, target] of [
    ["BR", "pt-br"],
    ["PT", "pt-br"],
    ["FR", "en"],
  ]) {
    const result = await request.get("/", {
      headers: { "x-vercel-ip-country": country },
      maxRedirects: 0,
    });
    expect(result.status()).toBe(307);
    expect(result.headers().location).toContain("/" + target);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pt-br");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByRole("link", { name: "Baixar launcher" })).toHaveAttribute(
    "href",
    /\/releases\/latest\/download\/TheLastTeacher-Setup-win-x64\.exe$/,
  );
  await expect(page.getByRole("heading", { name: "Escolha seu lutador" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Read in English" }).click();
  await expect(page.getByRole("link", { name: "Download launcher" })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator("video source")).toHaveAttribute("src", "/media/trailer.mp4");
  const duration = await page.locator("video").evaluate(async (video: HTMLVideoElement) => {
    video.preload = "metadata";
    video.load();
    if (video.readyState === 0) {
      await new Promise<void>((resolve, reject) => {
        video.addEventListener("loadedmetadata", () => resolve(), { once: true });
        video.addEventListener("error", () => reject(video.error), { once: true });
      });
    }
    return video.duration;
  });
  expect(duration).toBeGreaterThan(10);
});

test("accepts an English suggestion without contact details or attachments", async ({ page }) => {
  await page.goto("/en/support");
  await page.getByLabel("Report type").selectOption("suggestion");
  await page.getByLabel("Product").selectOption("site");
  await page.getByLabel("Report title").fill("Keyboard shortcuts on the website");
  await page
    .getByLabel("What do you suggest?")
    .fill("Add keyboard shortcuts to the patch history.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("heading", { name: "Report sent" })).toBeVisible();
});

test("a permanent collaborator can return and loses access on suspension", async ({
  page,
  browser,
}) => {
  await signIn(page);
  await page.getByText("Collaborators", { exact: true }).click();
  const email = "qa-collaborator@example.test";
  await page.getByLabel("Collaborator email").fill(email);
  await page.getByLabel("Account type").selectOption("permanent");
  await page.getByRole("button", { name: "Create invitation" }).click();
  const field = page.getByLabel("Invitation link");
  await expect(field).not.toHaveValue("");
  const link = await field.inputValue();
  const collaborator = await browser.newPage({ baseURL: origin });
  const password = "An isolated team credential";
  await collaborator.goto(link);
  await collaborator.getByLabel("Choose your password").fill(password);
  await collaborator.getByLabel("Confirm password").fill(password);
  await collaborator.getByRole("button", { name: "Activate access" }).click();
  await expect(collaborator.getByRole("status")).toHaveText("Access activated.");
  const replay = await collaborator.request.post("/api/admin/activate", {
    headers: { origin },
    data: { invite: new URL(link).hash.slice(1), password },
  });
  expect(replay.status()).toBe(400);
  await collaborator.getByRole("link", { name: "Open team access" }).click();
  await collaborator.getByLabel("E-mail").fill(email);
  await collaborator.getByLabel("Password").fill(password);
  await collaborator.getByRole("button", { name: "Sign in" }).click();
  await expect(collaborator.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(collaborator.getByText("Collaborators", { exact: true })).toHaveCount(0);
  expect((await collaborator.request.get("/api/admin/collaborators")).status()).toBe(403);
  expect(
    (
      await collaborator.request.delete("/api/admin/reports/" + randomUUID(), {
        headers: { origin },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await collaborator.request.post("/api/admin/patches", {
        headers: { origin },
        data: { version: "9.1.1", pt: ["Teste"], en: ["Test"] },
      })
    ).status(),
  ).toBe(403);
  expect(
    (await collaborator.request.post("/api/admin/logout", { headers: { origin } })).status(),
  ).toBe(200);
  expect(
    (
      await collaborator.request.post("/api/admin/login", {
        headers: { origin },
        data: { email, password },
      })
    ).status(),
  ).toBe(200);
  const member = page.getByRole("form", { name: email });
  await member.getByLabel("Active access").uncheck();
  await member.getByRole("button", { name: "Save permissions" }).click();
  await expect(member.getByText("Suspended", { exact: true })).toBeVisible();
  expect((await collaborator.request.get("/api/admin/reports")).status()).toBe(403);
  await collaborator.close();
});

test("a single-use account claims one session during concurrent sign-ins and logout revokes it", async ({
  page,
  browser,
  request,
}) => {
  await signIn(page);
  await page.getByText("Collaborators", { exact: true }).click();
  const email = "qa-single@example.test";
  const password = "An isolated single-use credential";
  await page.getByLabel("Collaborator email").fill(email);
  await page.getByLabel("Account type").selectOption("single_session");
  await page.getByRole("button", { name: "Create invitation" }).click();
  const link = await page.getByLabel("Invitation link").inputValue();
  const headers = { origin };
  const first = await browser.newContext({ baseURL: origin });
  const second = await browser.newContext({ baseURL: origin });
  try {
    const activation = await first.request.post("/api/admin/activate", {
      headers,
      data: { invite: new URL(link).hash.slice(1), password },
    });
    expect(activation.status()).toBe(200);
    const contenders = [first, second];
    const signIns = await Promise.all(
      contenders.map((context) =>
        context.request.post("/api/admin/login", {
          headers,
          data: { email, password },
        }),
      ),
    );
    expect(signIns.map((login) => login.status()).sort()).toEqual([200, 401]);
    const winner = contenders[signIns.findIndex((login) => login.ok())];
    const loser = contenders.find((context) => context !== winner)!;
    expect((await loser.request.get("/api/admin/me")).status()).toBe(401);
    expect(await (await winner.request.get("/api/admin/me")).json()).toMatchObject({
      accessMode: "single_session",
    });
    expect((await winner.request.get("/api/admin/reports")).status()).toBe(200);
    const savedCookie = (await winner.cookies()).find((cookie) => cookie.name === "tlt_support")!;
    expect(savedCookie.httpOnly).toBe(true);
    expect(savedCookie.expires - Date.now() / 1000).toBeLessThanOrEqual(3600);
    expect((await winner.request.post("/api/admin/logout", { headers })).status()).toBe(200);
    expect(
      (
        await request.get("/api/admin/reports", {
          headers: { cookie: savedCookie.name + "=" + savedCookie.value },
        })
      ).status(),
    ).toBe(401);
    const retry = await winner.request.post("/api/admin/login", {
      headers,
      data: { email, password },
    });
    expect(retry.status()).toBe(401);
    expect(await retry.json()).toEqual({ error: "single_session_used" });
    await page.reload();
    await page.getByText("Collaborators", { exact: true }).click();
    await expect(page.getByRole("form", { name: email }).getByText("Access used")).toBeVisible();
  } finally {
    await first.close();
    await second.close();
  }
});

test("three localized patch histories and immediate site note publication", async ({ page }) => {
  await page.goto("/pt-br/changelog");
  await expect(page.getByRole("heading", { name: /Versão/ }).first()).toBeVisible();
  await page.getByRole("link", { name: "Launcher", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Versão/ }).first()).toBeVisible();
  await page.getByRole("link", { name: "Site", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Versão 1.0.0" })).toBeVisible();
  await signIn(page);
  await page.locator("summary").filter({ hasText: "Publish website patch notes" }).click();
  await page.getByLabel("Version", { exact: true }).fill("1.0.1");
  await page.getByLabel("Portuguese (one item per line)").fill("Melhoria no formulário.");
  await page.getByLabel("English (one item per line)").fill("Report form improvements.");
  await page.getByRole("button", { name: "Publish patch note" }).click();
  await expect(page.getByRole("status")).toContainText("1.0.1");
  await page.goto("/pt-br/changelog?product=site");
  await expect(page.getByText("Melhoria no formulário.")).toBeVisible();
  await page.goto("/en/changelog?product=site");
  await expect(page.getByText("Report form improvements.")).toBeVisible();
});

test("submits a bilingual report with contact and attachments, and triages in the admin panel", async ({
  page,
  request,
}) => {
  await page.goto("/pt-br/support");
  await page.getByLabel("Título do relato").fill("Tela congelada na arena");
  await page
    .getByLabel("O que aconteceu?")
    .fill("A luta trava ao selecionar a arena na segunda partida.");
  await page.getByLabel("Versão do produto").fill("1.0.3");
  await page.getByLabel("Contato de preferência").selectOption("discord");
  await page.getByLabel("Nome de usuário").fill("player.qa");
  const video = Buffer.alloc(5_000_000);
  video.writeUInt32BE(24, 0);
  video.write("ftyp", 4);
  video.write("isom", 8);
  await page.getByLabel("Anexos").setInputFiles([
    {
      name: "example.png",
      mimeType: "image/png",
      buffer: Buffer.from("89504e470d0a1a0a0000000d4948445200000001", "hex"),
    },
    { name: "example.mp4", mimeType: "video/mp4", buffer: video },
  ]);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Enviar relato" }).click();
  await expect(page.getByRole("heading", { name: "Relato enviado" })).toBeVisible();
  await expect(page.getByText(/anexos ficaram pendentes/)).toHaveCount(0);
  expect((await request.get("/api/admin/reports")).status()).toBe(401);
  await signIn(page);
  await page.getByRole("button", { name: /Tela congelada na arena/ }).click();
  const detail = page.getByRole("region", { name: "Report details" });
  await expect(detail).toContainText("player.qa");
  await expect(detail.getByRole("link", { name: /Download attachment/ })).toHaveCount(2);
  const href = await detail
    .getByRole("link", { name: /Download attachment/ })
    .first()
    .getAttribute("href");
  expect((await request.get(href!)).status()).toBe(401);
  const download = await page.request.get(href!);
  expect(download.ok()).toBe(true);
  expect(download.headers()["content-disposition"]).toContain("attachment");
  await detail.getByLabel("Change status").selectOption("resolved");
  await expect(
    page.getByRole("button", { name: /Tela congelada na arena.*Resolved/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect((await page.request.get("/api/admin/reports")).status()).toBe(401);
});

test("accepts native diagnostics once and rejects injected data and cross-origin reports", async ({
  page,
  request,
}) => {
  const payload = {
    eventId: randomUUID(),
    component: "launcher",
    locale: "en",
    code: "LAUNCHER_OPERATION_ERROR",
    launcherVersion: "1.1.21",
  };
  expect((await request.post("/api/support/diagnostics", { data: payload })).status()).toBe(201);
  expect((await request.post("/api/support/diagnostics", { data: payload })).status()).toBe(201);
  expect(
    (
      await request.post("/api/support/diagnostics", { data: { ...payload, username: "user" } })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/support/diagnostics", {
        headers: { origin: "https://example.net" },
        data: payload,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/admin/login", {
        headers: { origin },
        data: { email: "qa@example.test", password: "wrong" },
      })
    ).status(),
  ).toBe(401);
  expect((await request.get("/api/maintenance")).status()).toBe(401);
  expect(
    (
      await request.get("/api/maintenance", { headers: { authorization: "Bearer local-e2e-cron" } })
    ).status(),
  ).toBe(200);
  await signIn(page);
  await expect(page.getByRole("button", { name: /LAUNCHER_OPERATION_ERROR/ })).toHaveCount(1);
});
