import {
  accountEntry,
  createServerWithVoiceChannel,
  expect,
  joinServer,
  login,
  newClientPage,
  prepareContext,
  preparePage,
  test,
} from "../lib/session";
import { apiAs, closeAll, newUser, openSettings, shot } from "../lib/social";
import {
  ICON_SHA256,
  UPSTREAM_THEME,
  avatarRadiusNear,
  bodyFont,
  darkScene,
  expectNoStoat,
  expectRadii,
  iconStyle,
  radii,
  seedTheme,
  sha256,
  stoatLeaks,
  stored,
} from "../lib/brand";

// The brand guard: the spec's "The guard" (docs/superpowers/specs/
// 2026-12-07-dablo-rebrand-design.md). Run after each upstream refresh and before
// each rollout. Screenshots brand-login, brand-chat and brand-settings are for
// comparing by eye with approved-chat.png and approved-settings.png in the spec's
// assets folder (same scene as the preview script that made them); no pixel diff.

const PLEX = "IBM Plex Sans Variable";
const FILLED = /"FILL" 1(\D|$)/;

/** Every user-settings page reachable from the sidebar (UserSettings.tsx), minus Log Out. */
const SETTINGS_PAGES: (string | RegExp)[] = [
  // The account card's text node sits next to the display name (_AccountCard.tsx).
  /My Account$/,
  "Profile",
  "Sessions",
  "My Bots",
  "Feedback",
  /^Voice( & Video)?$/,
  "Appearance",
  "Notifications",
  "Language",
  "Advanced",
];

// Negative control: the detector itself, on a blank page with planted leaks, so a
// broken detector cannot pass as a clean build.
test("the Stoat detector finds planted leaks and nothing else", async ({ page }) => {
  await page.route("**/__e2e__/detector", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>e2e</title><body>
        <p>clean text</p>
        <span>Stoat</span>
        <div title="stoat">t</div>
        <img alt="A STOAT" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="4" height="4">
        <input placeholder="Search Stoat">
        <button aria-label="Open stoat">b</button>
        <span>Anna Stoatista palautetta</span>
        <span>Revoltot</span>
        <div title="revolt">r</div>
        <a href="https://stoat.chat/x">l1</a>
        <a href="https://stoat.gg/x">l2</a>
        <a href="https://admin.stoatinternal.com/">l3</a>
        <a href="https://autumn.revolt.chat/x">l4</a>
        <a href="https://revoltusercontent.com/x">l5</a>
        <a href="https://bsky.app/profile/x">l6</a>
        <a href="https://github.com/stoatchat/for-web">l7</a>
        <a href="https://ko-fi.com/stoatchat">l8</a>
        <a href="https://github.com/Kildall/dablo">clean link</a>
        <span style="display:none">Stoat hidden</span>
        <div id="host"></div>
        <script>
          document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = "<b>Stoat in shadow</b>";
        </script>
      </body>`,
    }),
  );
  await page.goto("/__e2e__/detector");
  const found = await stoatLeaks(page);
  const expected = [
    "text <span>: Stoat",
    'title <div>: stoat',
    "alt <img>: A STOAT",
    "placeholder <input>: Search Stoat",
    "aria-label <button>: Open stoat",
    "text <span>: Anna Stoatista palautetta",
    "text <span>: Revoltot",
    "title <div>: revolt",
    "link <a>: https://stoat.chat/x",
    "link <a>: https://stoat.gg/x",
    "link <a>: https://admin.stoatinternal.com/",
    "link <a>: https://autumn.revolt.chat/x",
    "link <a>: https://revoltusercontent.com/x",
    "link <a>: https://bsky.app/profile/x",
    "link <a>: https://github.com/stoatchat/for-web",
    "link <a>: https://ko-fi.com/stoatchat",
    "text <b>: Stoat in shadow",
  ];
  expect([...found].sort()).toEqual([...expected].sort());
});

test("login and sign-up: name, mark, links, corners, typeface", async ({ browser, baseURL }, testInfo) => {
  const anon = await newClientPage(browser, baseURL);
  try {
    await darkScene(anon);
    await anon.goto("/login/auth");
    const logIn = anon.getByRole("button", { name: "Log in", exact: true });
    await expect(logIn).toBeVisible({ timeout: 60_000 });

    await expect(anon).toHaveTitle("Dablo");
    await expectNoStoat(anon, "the login page");

    const manifestHref = await anon.locator('link[rel="manifest"]').getAttribute("href");
    expect(manifestHref, "manifest link").toBeTruthy();
    const manifest = (await (await anon.request.get(new URL(manifestHref!, anon.url()).href)).json()) as {
      name?: string;
      short_name?: string;
    };
    expect(manifest.name).toBe("Dablo");
    expect(manifest.short_name).toBe("Dablo");

    const iconHref = await anon.locator('link[rel~="icon"]').first().getAttribute("href");
    expect(iconHref, "favicon link").toBeTruthy();
    const icon = await anon.request.get(new URL(iconHref!, anon.url()).href);
    expect(icon.ok(), `favicon ${iconHref}`).toBe(true);
    expect(sha256(await icon.body()), "favicon bytes equal web/packages/client/assets/web/icon.ico").toBe(ICON_SHA256);

    // A filled button (Button.tsx, size sm, round): the pill becomes 10px.
    await expectRadii(logIn, ["10px", "10px", "10px", "10px"], "the Log in button");
    // A fresh profile: IBM Plex Sans and rounded filled icons.
    expect(await bodyFont(anon)).toBe(PLEX);

    // The login art (brand/look/login-art.svg, look/login-art-*): a layer filling
    // the hero, under the wordmark. svgo keeps the viewBox, so it names the art.
    const hero = anon.locator("main > section").first();
    const art = hero.locator(':scope > svg[viewBox="0 0 600 820"]');
    const wordmark = hero.locator(":scope > div > svg");
    await expect(art).toHaveCount(1);
    await expect(art).toBeVisible();
    await expect(art).toHaveAttribute("aria-hidden", "true");
    const artBox = await art.boundingBox();
    expect(artBox, "login art box").toBeTruthy();
    expect(artBox!.width, "login art width at 1280x800").toBeGreaterThanOrEqual(300);
    expect(artBox!.height, "login art height at 1280x800").toBeGreaterThanOrEqual(300);
    await expect(wordmark).toBeVisible();
    const layers = await art.evaluate((svg) => {
      const brand = svg.parentElement!.querySelector(":scope > div")!;
      const z = (el: Element) => getComputedStyle(el);
      return {
        art: [z(svg).position, z(svg).zIndex, z(svg).pointerEvents],
        brand: [z(brand).position, z(brand).zIndex],
      };
    });
    expect(layers.art, "art: absolute, z-index 0, no pointer events").toEqual(["absolute", "0", "none"]);
    expect(layers.brand, "wordmark above the art").toEqual(["relative", "1"]);

    await anon.evaluate(() => document.fonts.ready);
    await anon.waitForTimeout(4000);
    await shot(anon, testInfo, "brand-login");

    // A narrow desktop: the hero is still shown (it hides below 900px).
    await anon.setViewportSize({ width: 1000, height: 800 });
    await expect(art).toBeVisible();
    await expect(wordmark).toBeVisible();
    await anon.waitForTimeout(1000);
    await shot(anon, testInfo, "brand-login-1000");

    await anon.goto("/login/create");
    await expect(anon.getByRole("button", { name: "Create account", exact: true })).toBeVisible({ timeout: 60_000 });
    await expectNoStoat(anon, "the sign-up page");
  } finally {
    await closeAll([anon]);
  }
});

// The title bar (look/titlebar-mark-*): the d·b mark, not the "Dablo" lettering.
// Titlebar.tsx shows the bar when `window.native` is set and
// `window.desktopConfig.get().customFrame` is true (the desktop shell's preload);
// an init script defines just what the login page reads, so the bar renders as in
// the Windows/Linux desktop app (window buttons included). The login page mounts
// <Titlebar /> too, so no account is needed.
test("title bar: the mark, square and 18px, no lettering", async ({ browser, baseURL }, testInfo) => {
  const anon = await newClientPage(browser, baseURL);
  try {
    await anon.addInitScript(() => {
      const noop = () => {};
      Object.assign(window, {
        native: {
          minimise: noop,
          maximise: noop,
          close: noop,
          versions: { desktop: () => "e2e", electron: () => "", node: () => "", chrome: () => "" },
        },
        desktopConfig: {
          get: () => ({ customFrame: true, windowState: { isMaximised: false } }),
          set: noop,
          getAutostart: async () => false,
          setAutostart: async (v: boolean) => v,
        },
      });
    });
    await darkScene(anon);
    await anon.goto("/login/auth");
    await expect(anon.getByRole("button", { name: "Log in", exact: true })).toBeVisible({ timeout: 60_000 });

    // The login hero's wordmark is aria-hidden, so the only image named Dablo is the mark.
    const mark = anon.getByRole("img", { name: "Dablo", exact: true });
    await expect(mark).toHaveCount(1);
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute("viewBox", "0 0 512 512");
    // svg > Title > Base (the 29px bar) > Motion.div (animates its height to 29px)
    const bar = mark.locator("xpath=ancestor::div[2]");
    const motion = mark.locator("xpath=ancestor::div[3]");
    await expect.poll(async () => Math.round((await motion.boundingBox())?.height ?? 0)).toBe(29);

    const m = (await mark.boundingBox())!;
    const b = (await bar.boundingBox())!;
    expect(b.y, "the bar is at the top of the window").toBeLessThan(1);
    expect(Math.abs(b.height - 29), "bar height").toBeLessThan(0.5);
    expect(Math.abs(m.height - 18), "mark height").toBeLessThan(0.5);
    expect(Math.abs(m.width - m.height), "mark is square").toBeLessThan(0.5);
    expect(m.x - b.x, "mark at the start of the bar").toBeLessThan(40);
    expect(Math.abs(m.y + m.height / 2 - (b.y + b.height / 2)), "mark centred vertically").toBeLessThan(1.5);

    // Its own colours: the purple tile and the white d·b, not one inherited fill.
    const fills = await mark.evaluate((svg) =>
      [...new Set([...svg.querySelectorAll("rect, path, circle, ellipse, polygon")].map((el) => getComputedStyle(el).fill))].sort(),
    );
    expect(fills, "mark fills").toEqual(["rgb(138, 37, 234)", "rgb(255, 255, 255)"]);

    // No lettering: no wordmark svg (viewBox 0 0 2548 752), no wide svg, no name as text.
    await expect(bar.locator('svg[viewBox="0 0 2548 752"]')).toHaveCount(0);
    const wide = await bar.locator("svg").evaluateAll((svgs) =>
      svgs
        .map((s) => s.getBoundingClientRect())
        .filter((r) => r.width > 0 && Math.abs(r.width - r.height) > 0.5).length,
    );
    expect(wide, "non-square svgs in the title bar").toBe(0);
    expect(await bar.innerText()).not.toMatch(/dablo|stoat|revolt/i);

    await anon.evaluate(() => document.fonts.ready);
    await anon.waitForTimeout(1000);
    const path = testInfo.outputPath("brand-titlebar.png");
    const width = anon.viewportSize()?.width ?? 1280;
    await anon.screenshot({ path, clip: { x: 0, y: 0, width, height: 60 } });
    await testInfo.attach("brand-titlebar", { path, contentType: "image/png" });
  } finally {
    await closeAll([anon]);
  }
});

// A translation that inflects the name (brand/rules/name.mjs, name-po-inflected):
// Finnish, chosen by the browser's language. "Ehdota uusia toimintoja Stoatiin" on
// the Feedback page must read "Dabloiin".
test("a translation (Finnish): login and Feedback page name no Stoat", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const u = await newUser(browser, baseURL, "kaisa");
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, serviceWorkers: "block", locale: "fi-FI" });
  await prepareContext(context);
  const fi = await context.newPage();
  await preparePage(fi);
  try {
    await fi.goto("/login/auth");
    const password = fi.locator('mdui-text-field[name="password"]');
    await expect(password).toBeVisible({ timeout: 60_000 });
    // the Finnish catalog is active
    await expect
      .poll(() => password.evaluate((el) => (el as HTMLElement & { label?: string }).label))
      .toBe("Salasana");
    await expectNoStoat(fi, "the Finnish login page");

    await login(fi, u.creds);
    await openSettings(fi, u.creds.username);
    await fi.getByText("Palaute", { exact: true }).first().click();
    await expect(fi.getByText(/Ehdota uusia toimintoja Dabloiin/)).toBeVisible();
    await expectNoStoat(fi, "the Finnish Feedback page");
  } finally {
    await closeAll([u.page, fi]);
  }
});

test("chat, settings and home: name, links, corners, selectors, icons, typeface", async (
  { browser, baseURL },
  testInfo,
) => {
  test.setTimeout(600_000);
  const a = await newUser(browser, baseURL, "ana");
  const b = await newUser(browser, baseURL, "beto");
  try {
    for (const p of [a.page, b.page]) await darkScene(p);

    // The scene of preview-spike.spec.ts.txt: a server with a voice channel, two
    // members, six messages in the text channel.
    const server = await createServerWithVoiceChannel(a.page, "casa");
    await joinServer(b.page, server.inviteCode);
    const apiA = await apiAs(a.page);
    const apiB = await apiAs(b.page);
    const srv = await apiA.get<{ channels: string[] }>(`/servers/${server.serverId}`);
    const text = srv.channels.find((c) => c !== server.voiceChannelId) ?? srv.channels[0];
    const lines: [typeof apiA, string][] = [
      [apiA, "che, alguien para jugar esta noche?"],
      [apiB, "yo me sumo tipo 22"],
      [apiB, "aviso que hoy estoy con el micro nuevo"],
      [apiA, "joya. armo la sala y les paso el link"],
      [apiA, "**ojo** que el server se reinicia a las 3"],
      [apiB, "anotado `03:00` :thumbsup:"],
    ];
    for (const [api, content] of lines) await api.post(`/channels/${text}/messages`, { content });

    await a.page.goto(`/server/${server.serverId}/channel/${text}`);
    await a.page.getByText("anotado").first().waitFor({ timeout: 60_000 });
    await expectNoStoat(a.page, "a server channel");

    // A message avatar (no explicit shape: the avatar-shape setting, default 32).
    await expect.poll(() => avatarRadiusNear(a.page, "che, alguien para jugar esta noche?")).toBe("32%");
    // A status dot stays round: the presence dot is an SVG circle
    // (UserStatus.Graphic), not a box with a radius, so check that it is one.
    const dot = a.page.locator('svg circle[cx="27"][cy="27"]').first();
    await expect(dot).toBeVisible();
    const box = (await dot.boundingBox())!;
    expect(Math.abs(box.width - box.height), "status dot is round").toBeLessThan(0.5);
    // A server icon in the rail (Avatar shape="circle", 22px or more) is a soft square.
    const serverIcon = a.page.locator(`a[href^="/server/${server.serverId}"] svg foreignObject > div`).first();
    await expectRadii(serverIcon, ["32%", "32%", "32%", "32%"], "the server icon in the rail");

    expect(await bodyFont(a.page)).toBe(PLEX);
    const gear = await iconStyle(a.page, "settings");
    expect(gear.family).toBe("Material Symbols Rounded");
    expect(gear.variation).toMatch(FILLED);

    await a.page.evaluate(() => document.fonts.ready);
    await a.page.waitForTimeout(1000);
    await shot(a.page, testInfo, "brand-chat");

    // Context-menu radio glyphs keep "off" as an outline (FILL 0).
    await a.page.locator(`a[href^="/server/${server.serverId}"]`).first().click({ button: "right" });
    // The menu's opening animation covers its items for a moment: hover by force.
    await a.page.locator("#floating").getByText("Notifications", { exact: true }).hover({ force: true });
    await expect(a.page.locator("#floating").getByText("All Messages", { exact: true })).toBeVisible();
    const off = await iconStyle(a.page, "radio_button_unchecked");
    expect(off.family).toBe("Material Symbols Rounded");
    expect(off.variation).toMatch(/"FILL" 0(\D|$)/);
    await shot(a.page, testInfo, "brand-menu");
    await a.page.keyboard.press("Escape");

    // Appearance: the option selector (Light / Dark / System).
    await openSettings(a.page, a.creds.username);
    await a.page.getByText("Appearance", { exact: true }).first().click();
    const light = a.page.getByRole("button", { name: "Light", exact: true });
    const dark = a.page.getByRole("button", { name: "Dark", exact: true });
    const system = a.page.getByRole("button", { name: "System", exact: true });
    await expect(system).toBeVisible();
    const START = ["10px", "0px", "0px", "10px"];
    const MIDDLE = ["0px", "0px", "0px", "0px"];
    const END = ["0px", "10px", "10px", "0px"];
    // System is chosen on a fresh profile.
    await expectRadii(light, START, "Light (not chosen)");
    await expectRadii(dark, MIDDLE, "Dark (not chosen)");
    await expectRadii(system, END, "System (chosen)");
    expect(await system.evaluate((el) => getComputedStyle(el.parentElement!).columnGap), "selector gaps").toBe("2px");
    const bg = (l: typeof light) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg(system), "the chosen option differs by colour").not.toBe(await bg(dark));

    await dark.click();
    await expectRadii(dark, MIDDLE, "Dark (chosen)");
    await expectRadii(system, END, "System (not chosen)");
    await light.click();
    await expectRadii(light, START, "Light (chosen)");
    await expectRadii(dark, MIDDLE, "Dark (not chosen again)");
    await system.click();
    await expectRadii(system, END, "System (chosen again)");
    expect(await radii(light)).toEqual(START);
    // Colour swatches (Buttons with their own background): only the chosen one is ringed.
    const outlines = await a.page
      .locator('button[style*="background-color"]')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).outlineStyle));
    expect(outlines.length, "colour swatches").toBe(7);
    expect(outlines.filter((s) => s === "solid"), "only the chosen swatch is ringed").toHaveLength(1);

    await a.page.evaluate(() => document.fonts.ready);
    await a.page.waitForTimeout(1000);
    await shot(a.page, testInfo, "brand-settings");

    // For the eye only: the lower half of Appearance (avatar-shape presets, sliders,
    // font pickers) and a dialog (the avatar-shape "Custom" modal).
    await a.page.mouse.move(720, 500);
    await a.page.mouse.wheel(0, 450);
    await a.page.waitForTimeout(500);
    await shot(a.page, testInfo, "brand-settings-lower");
    await a.page.getByRole("button", { name: "Custom", exact: true }).click();
    await a.page.waitForTimeout(1000);
    await shot(a.page, testInfo, "brand-dialog");
    await a.page.keyboard.press("Escape");
    await a.page.waitForTimeout(500);

    // Every user-settings page.
    for (const [i, name] of SETTINGS_PAGES.entries()) {
      await a.page.getByText(name, { exact: true }).first().click();
      // Pages render without a common marker; give the content a moment.
      await a.page.waitForTimeout(1500);
      await expectNoStoat(a.page, `the settings page ${String(name)}`);
      await shot(a.page, testInfo, `brand-settings-page-${i}`);
    }
    await a.page.keyboard.press("Escape");

    // Home (friends is home: src/index.tsx HomeRedirect).
    await a.page.goto("/app");
    await expect(a.page).toHaveURL(/\/friends$/);
    await expect(accountEntry(a.page, a.creds.username)).toBeVisible();
    await a.page.waitForTimeout(1500);
    await expectNoStoat(a.page, "home");
    await shot(a.page, testInfo, "brand-home");
  } finally {
    await closeAll([a.page, b.page]);
  }
});

test("a stored Inter / round-avatar profile is moved once", async ({ browser, baseURL }) => {
  const u = await newUser(browser, baseURL, "move");
  try {
    await seedTheme(u.page, u.id, UPSTREAM_THEME);
    await u.page.goto("/friends");
    await expect(accountEntry(u.page, u.creds.username)).toBeVisible({ timeout: 60_000 });

    await expect
      .poll(() => stored(u.page, u.id, "theme"), { message: "stored theme after the move" })
      .toMatchObject({ interfaceFont: PLEX, avatarRadius: 32, dabloLookMoved: true });
    expect(await bodyFont(u.page)).toBe(PLEX);

    // Switching back to Inter is kept across a reload.
    await openSettings(u.page, u.creds.username);
    await u.page.getByText("Appearance", { exact: true }).first().click();
    await u.page.locator("button").filter({ hasText: "Interface Font" }).click();
    await u.page.locator('mdui-menu-item[value="Inter"]').click();
    await expect
      .poll(() => stored(u.page, u.id, "theme"), { message: "Inter reached IndexedDB" })
      .toMatchObject({ interfaceFont: "Inter" });

    await u.page.reload();
    await expect(accountEntry(u.page, u.creds.username)).toBeVisible({ timeout: 60_000 });
    expect(await bodyFont(u.page)).toBe("Inter");
    expect(await stored(u.page, u.id, "theme")).toMatchObject({ interfaceFont: "Inter", avatarRadius: 32 });
  } finally {
    await closeAll([u.page]);
  }
});
