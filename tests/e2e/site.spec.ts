import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

const origin = "http://127.0.0.1:3090";
async function signIn(page: Page) {
  await page.goto("/en/admin");
  await page.getByLabel("E-mail").fill("qa@example.test");
  await page.getByLabel("Password", { exact: true }).fill("test-credential-for-local-qa");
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
  const navigation = page.getByRole("navigation", { name: "Navegação principal" });
  const gameLink = await navigation.getByRole("link", { name: "O jogo" }).boundingBox();
  const supportLink = await navigation.getByRole("link", { name: "Suporte" }).boundingBox();
  expect((gameLink!.x + supportLink!.x + supportLink!.width) / 2).toBeCloseTo(195, 0);
  await expect(page.getByRole("link", { name: "Baixar launcher" })).toHaveAttribute(
    "href",
    /\/releases\/latest\/download\/TheLastTeacher-Setup-win-x64\.exe$/,
  );
  await expect(page.getByRole("heading", { name: "Escolha seu lutador" })).toBeVisible();
  for (const subject of ["História e Filosofia", "Artes", "TI, programação e design", "Química"])
    await expect(page.locator(".fighter-grid").getByText(subject, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Read in English" }).click();
  await expect(page.getByRole("link", { name: "Download launcher" })).toBeVisible();
  for (const subject of [
    "History and Philosophy",
    "Art",
    "IT, programming and design",
    "Chemistry",
  ])
    await expect(page.locator(".fighter-grid").getByText(subject, { exact: true })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
});

test("Tab starts on the site logo and moves to the main navigation in both languages", async ({
  page,
}) => {
  for (const [locale, gameLink] of [
    ["pt-br", "O jogo"],
    ["en", "The game"],
  ]) {
    await page.goto(`/${locale}`);
    const header = page.getByRole("banner");
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("link", { name: /Ir ao conteúdo|Skip to content/ })).toHaveCount(0);
    await page.keyboard.press("Tab");
    await expect(header.getByRole("link", { name: "The Last Teacher" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(header.getByRole("link", { name: gameLink, exact: true })).toBeFocused();
  }
});

for (const { width, source, locale, button } of [
  {
    width: 390,
    source: "/media/optimized/trailer-mobile-v2.mp4",
    locale: "pt-br",
    button: "Reproduzir trailer",
  },
  { width: 1440, source: "/media/trailer.mp4", locale: "en", button: "Play trailer" },
]) {
  test(`only requests the trailer after playback is selected at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const media = new Set<string>();
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.endsWith(".mp4")) media.add(pathname);
    });
    await page.goto(`/${locale}`);
    const play = page.getByRole("button", { name: button });
    await play.scrollIntoViewIfNeeded();
    await expect(page.locator("#trailer video")).toHaveCount(0);
    expect(media.size).toBe(0);
    await play.click();
    const player = page.locator("#trailer video");
    await expect(player).toHaveAttribute("src", source);
    await expect(player).toHaveJSProperty("muted", false);
    await expect
      .poll(() => player.evaluate((video) => (video as HTMLVideoElement).duration))
      .toBe(13);
    await expect
      .poll(() => player.evaluate((video) => (video as HTMLVideoElement).currentTime))
      .toBeGreaterThan(0);
    expect([...media]).toEqual([source]);
  });
}

test("centers team sign-in between the header and footer on desktop and mobile", async ({
  page,
}) => {
  for (const { locale, heading, viewport } of [
    { locale: "pt-br", heading: "Área da equipe", viewport: { width: 1440, height: 900 } },
    { locale: "en", heading: "Team access", viewport: { width: 390, height: 844 } },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/${locale}/admin`);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    const form = page.locator("main form");
    await expect(form).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const [main, group, card, footer] = await Promise.all(
      ["main", ".team-access", "main form", "footer"].map((selector) =>
        page.locator(selector).boundingBox(),
      ),
    );
    expect(Math.abs(card!.x + card!.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(group!.y + group!.height / 2 - (main!.y + main!.height / 2))).toBeLessThan(2);
    expect(footer!.y + footer!.height).toBeCloseTo(viewport.height, 0);
  }
});

test("masks the login password by default and lets the user toggle visibility", async ({
  page,
}) => {
  for (const [locale, width, label, show, hide] of [
    ["pt-br", 390, "Senha", "Mostrar senha", "Ocultar senha"],
    ["en", 1440, "Password", "Show password", "Hide password"],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/${locale}/admin`);
    const password = page.getByLabel(label, { exact: true });
    await expect(password).toHaveAttribute("type", "password");
    await password.fill("synthetic-test-value");
    await page.getByRole("button", { name: show }).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue("synthetic-test-value");
    await page.getByRole("button", { name: hide }).press("Space");
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveValue("synthetic-test-value");
  }
});

test("centers the mobile footer and arranges its links in two even rows", async ({ page }) => {
  for (const [locale, width] of [
    ["pt-br", 390],
    ["en", 320],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/${locale}/admin`);
    const footer = page.getByRole("contentinfo");
    const [brand, links, first, second, third, fourth] = await Promise.all(
      [
        footer.getByText("The Last Teacher", { exact: true }),
        footer.getByRole("navigation"),
        ...(await footer.getByRole("link").all()),
      ].map((element) => element.boundingBox()),
    );
    for (const box of [brand, links])
      expect(Math.abs(box!.x + box!.width / 2 - width / 2)).toBeLessThan(2);
    expect(first!.y).toBeCloseTo(second!.y, 0);
    expect(third!.y).toBeCloseTo(fourth!.y, 0);
    expect(third!.y).toBeGreaterThan(first!.y);
    expect(first!.x).toBeCloseTo(third!.x, 0);
    expect(second!.x).toBeCloseTo(fourth!.x, 0);
  }
});

test("shows return links, centers the privacy text and opens GitHub in a new tab", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pt-br/privacy");
  const copy = await page.locator(".privacy-copy").boundingBox();
  expect(Math.abs(copy!.x + copy!.width / 2 - 195)).toBeLessThan(2);
  await page.getByRole("link", { name: "Voltar ao suporte" }).click();
  await expect(page.getByRole("heading", { name: "Suporte", exact: true })).toBeVisible();
  const form = await page.locator(".report-form").boundingBox();
  const guide = await page.locator(".support-guide").boundingBox();
  expect(guide!.y + guide!.height).toBeLessThan(form!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 900 });
  const desktopForm = await page.locator(".report-form").boundingBox();
  const desktopGuide = await page.locator(".support-guide").boundingBox();
  expect(desktopForm!.y).toBeCloseTo(desktopGuide!.y, 0);
  expect(desktopForm!.x + desktopForm!.width).toBeLessThan(desktopGuide!.x);
  await page.goto("/pt-br/changelog?product=launcher");
  await page.getByRole("link", { name: "Voltar ao início" }).click();
  await expect(page).toHaveURL(/\/pt-br$/);
  await context.route("https://github.com/Caetas123/*-the-last-teacher", (route) =>
    route.fulfill({ body: "GitHub destination" }),
  );
  for (const [name, path] of [
    ["Jogo no GitHub", "game-the-last-teacher"],
    ["Launcher no GitHub", "launcher-the-last-teacher"],
  ]) {
    const link = page.getByRole("link", { name });
    await expect(link).toHaveAttribute("target", "_blank");
    const [repository] = await Promise.all([context.waitForEvent("page"), link.click()]);
    await expect(repository).toHaveURL("https://github.com/Caetas123/" + path);
    await repository.close();
  }
  await expect(page).toHaveURL(/\/pt-br$/);
});

test("styles the open support dropdown and preserves native keyboard selection", async ({
  page,
}) => {
  await page.goto("/pt-br/support");
  const product = page.getByRole("combobox", { name: "Produto", exact: true });
  await product.focus();
  await page.keyboard.press("Space");
  await expect.poll(() => product.evaluate((select) => select.matches(":open"))).toBe(true);
  await expect
    .poll(() =>
      product.evaluate((select) => getComputedStyle(select, "::picker(select)").backgroundColor),
    )
    .toBe("rgb(13, 22, 37)");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(product).toHaveValue("launcher");
  await product.click();
  await expect.poll(() => product.evaluate((select) => select.matches(":open"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect.poll(() => product.evaluate((select) => select.matches(":open"))).toBe(false);
  await expect(product).toBeFocused();
});

test("localizes attachment selection and keeps the report draft when opening privacy", async ({
  page,
  context,
}) => {
  for (const { locale, width, choose, empty, single, pair, privacy, title, send, required } of [
    {
      locale: "pt-br",
      width: 390,
      choose: "Selecionar arquivos",
      empty: "Nenhum arquivo selecionado",
      single: "1 arquivo selecionado",
      pair: "2 arquivos selecionados",
      privacy: "política de privacidade",
      title: "Título do relato",
      send: "Enviar relato",
      required: "Preencha este campo.",
    },
    {
      locale: "en",
      width: 1440,
      choose: "Choose files",
      empty: "No files selected",
      single: "1 file selected",
      pair: "2 files selected",
      privacy: "privacy policy",
      title: "Report title",
      send: "Send report",
      required: "Fill in this field.",
    },
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/${locale}/support`);
    const attachments = page.locator(".report-attachments");
    const status = attachments.getByRole("status");
    await expect(status).toHaveText(empty);
    await page.getByRole("button", { name: send }).click();
    const reportTitle = page.getByLabel(title);
    await expect(reportTitle).toBeFocused();
    await expect(reportTitle).toHaveJSProperty("validationMessage", required);
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      attachments.getByText(choose, { exact: true }).click(),
    ]);
    const png = {
      name: "arena.png",
      mimeType: "image/png",
      buffer: Buffer.from("89504e47", "hex"),
    };
    await chooser.setFiles(png);
    await expect(status).toHaveText(single);
    await chooser.setFiles([png, { ...png, name: "round.png" }]);
    await expect(status).toHaveText(pair);
    await reportTitle.fill("QA attachment draft");
    await expect(reportTitle).toHaveJSProperty("validationMessage", "");
    const [policy] = await Promise.all([
      context.waitForEvent("page"),
      page.getByRole("link", { name: privacy }).click(),
    ]);
    await expect(policy).toHaveURL(new RegExp(`/${locale}/privacy$`));
    await policy.close();
    await expect(page).toHaveURL(new RegExp(`/${locale}/support$`));
    await expect(page.getByLabel(title)).toHaveValue("QA attachment draft");
    await expect(status).toHaveText(pair);
    await chooser.setFiles([]);
    await expect(status).toHaveText(empty);
  }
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
  request,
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
  await collaborator.getByLabel("Password", { exact: true }).fill(password);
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
  const previousCookie = (await collaborator.context().cookies()).find(
    (cookie) => cookie.name === "tlt_support",
  )!;
  expect(
    (await collaborator.request.post("/api/admin/logout", { headers: { origin } })).status(),
  ).toBe(200);
  expect(
    (
      await request.get("/api/admin/me", {
        headers: { cookie: previousCookie.name + "=" + previousCookie.value },
      })
    ).status(),
  ).toBe(401);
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
  expect((await collaborator.request.get("/api/admin/reports")).status()).toBe(401);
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
    expect(await retry.json()).toEqual({ error: "credentials" });
    await page.reload();
    await page.getByText("Collaborators", { exact: true }).click();
    await expect(page.getByRole("form", { name: email }).getByText("Access used")).toBeVisible();
  } finally {
    await first.close();
    await second.close();
  }
});

test("login failures look the same and abuse receives a retry interval", async ({
  page,
  request,
}) => {
  const headers = { origin, "x-tlt-qa-client": "192.0.2.10" };
  for (const email of ["not-an-email", "qa@example.test", "unregistered@example.test"]) {
    const result = await request.post("/api/admin/login", {
      headers,
      data: { email, password: "an invalid password" },
    });
    expect(result.status()).toBe(401);
    expect(await result.json()).toEqual({ error: "credentials" });
    expect(result.headers()["set-cookie"]).toBeUndefined();
  }
  await page.setExtraHTTPHeaders({ "x-tlt-qa-client": "192.0.2.11" });
  const response = await page.goto("/pt-br/admin");
  const policy = response?.headers()["content-security-policy"];
  expect(policy).toMatch(/script-src[^;]+'nonce-/);
  expect(policy?.match(/script-src [^;]+/)?.[0]).not.toContain("'unsafe-inline'");
  await page.getByLabel("E-mail").fill("inválido");
  await page.getByLabel("Senha", { exact: true }).fill("senha de teste");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Credenciais inválidas." })).toHaveText(
    "Credenciais inválidas.",
  );
  const flood = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      request.post("/api/admin/login", {
        headers,
        data: { email: `scan-${index}@example.test`, password: "an invalid password" },
      }),
    ),
  );
  expect(flood.filter((item) => item.status() === 401)).toHaveLength(9);
  const denied = flood.find((item) => item.status() === 429);
  expect(denied).toBeDefined();
  expect(Number(denied?.headers()["retry-after"])).toBeGreaterThan(0);
  expect(await denied?.json()).toEqual({ error: "rate" });
  const acrossClients = await Promise.all(
    Array.from({ length: 9 }, (_, index) =>
      request.post("/api/admin/login", {
        headers: { origin, "x-tlt-qa-client": `192.0.2.${40 + index}` },
        data: {
          email: index % 2 ? "rate-account@example.test" : "Rate-Account@example.test",
          password: "an invalid password",
        },
      }),
    ),
  );
  expect(acrossClients.filter((result) => result.status() === 401)).toHaveLength(8);
  expect(acrossClients.filter((result) => result.status() === 429)).toHaveLength(1);
});

test("API quotas protect public forms and protected downloads independently", async ({
  request,
}) => {
  const headers = { origin, "x-tlt-qa-client": "192.0.2.20" };
  const forms = await Promise.all(
    Array.from({ length: 9 }, () =>
      request.post("/api/support/reports", {
        headers,
        data: {},
      }),
    ),
  );
  expect(forms.filter((result) => result.status() === 400)).toHaveLength(8);
  expect(forms.filter((result) => result.status() === 429)).toHaveLength(1);
  expect((await request.post("/api/support/diagnostics", { headers, data: {} })).status()).toBe(
    400,
  );
  const reads = await Promise.all(
    Array.from({ length: 31 }, () => request.get("/api/admin/files/" + randomUUID(), { headers })),
  );
  expect(reads.filter((result) => result.status() === 401)).toHaveLength(30);
  expect(reads.filter((result) => result.status() === 429)).toHaveLength(1);
});

test("three localized patch histories and immediate site note publication", async ({ page }) => {
  await page.goto("/pt-br/changelog");
  await expect(page.getByRole("heading", { name: /Versão/ }).first()).toBeVisible();
  await page.getByRole("link", { name: "Launcher", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Versão/ }).first()).toBeVisible();
  const english = page.getByRole("link", { name: "Read in English" });
  await expect(english).toHaveAttribute("href", /product=launcher/);
  await english.click();
  await expect(page).toHaveURL(/\/en\/changelog\?product=launcher$/);
  await page.getByRole("link", { name: "Ler em português" }).click();
  await expect(page).toHaveURL(/\/pt-br\/changelog\?product=launcher$/);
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
  await expect(page.getByLabel("Versão do produto")).toBeHidden();
  await page.getByText("Detalhes do problema (opcional)", { exact: true }).click();
  await page.getByLabel("Versão do produto").fill("1.0.3");
  await page.getByLabel("Passos para repetir").fill("Escolha a arena na segunda partida.");
  await page.getByLabel("Contato de preferência").selectOption("whatsapp");
  const phone = page.getByLabel("Número do WhatsApp");
  await expect(phone).toHaveAttribute("type", "tel");
  await phone.fill("+1 (202) 555-0188");
  const [image, video] = await Promise.all(
    ["trailer-poster.png", "trailer.mp4"].map((name) =>
      readFile(new URL("../../public/media/" + name, import.meta.url)),
    ),
  );
  await page.getByLabel("Anexos").setInputFiles([
    {
      name: "example.png",
      mimeType: "image/png",
      buffer: image,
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
  await expect(detail).toContainText("WhatsApp · +12025550188");
  await expect(detail).toContainText("Escolha a arena na segunda partida.");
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
  await signIn(page);
  await expect(page.getByRole("button", { name: /LAUNCHER_OPERATION_ERROR/ })).toHaveCount(1);
});
