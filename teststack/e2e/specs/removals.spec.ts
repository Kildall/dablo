import { createServerWithVoiceChannel, expect, test } from "../lib/session";
import { apiAs, clickCheckbox, waitForSettingPersisted, closeAll, railTab, closeSettings, makeFriends, newUser, openSettings, shot } from "../lib/social";

// Tasks 12 (no Admin Panel entries), 13 (no Stripe), 14 (brand wordmark), and the
// removed Donate links.

test("built bundle has no admin panel, Stripe or Donate links", async ({ request, baseURL }) => {
  const html = await (await request.get("/")).text();
  const entry = new Set<string>();
  for (const match of html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) entry.add(match[1]);
  for (const tag of html.matchAll(/<link[^>]*>/g)) {
    if (/rel="modulepreload"/.test(tag[0])) {
      const href = tag[0].match(/\shref="([^"]+)"/);
      if (href) entry.add(href[1]);
    }
  }
  expect(entry.size, "no assets found in /").toBeGreaterThan(0);

  // Route-split pages (settings, admin) are dynamic imports that Vite does not
  // modulepreload, so follow every `./x.js` / `assets/x.js` reference recursively.
  const bodies = new Map<string, string>();
  const queue = [...entry].map((asset) => new URL(asset, baseURL).toString());
  const assetDir = queue[0].slice(0, queue[0].lastIndexOf("/") + 1);
  while (queue.length > 0 && bodies.size < 600) {
    const url = queue.shift()!;
    if (bodies.has(url)) continue;
    const response = await request.get(url);
    if (!response.ok() || !(response.headers()["content-type"] ?? "").includes("javascript")) continue; // not a real chunk (or SPA fallback)
    const body = await response.text();
    bodies.set(url, body);
    for (const ref of body.matchAll(/(?:\.\/|\/?assets\/)([A-Za-z0-9_.-]+\.js)\b/g)) {
      const next = assetDir + ref[1];
      if (!bodies.has(next)) queue.push(next);
    }
  }

  expect(bodies.size, "bundle crawl found suspiciously few chunks").toBeGreaterThanOrEqual(10);
  const forbidden = ["admin.stoatinternal.com", "ko-fi.com/stoatchat", "js.stripe.com"];
  for (const [url, body] of bodies) {
    expect(body.length, `${url} is empty`).toBeGreaterThan(0);
    for (const needle of forbidden) expect(body, `${url} contains ${needle}`).not.toContain(needle);
  }
});

test("brand wordmark is Dablo's lettering", async ({ page }, testInfo) => {
  await page.goto("/login");
  // web/packages/client/assets/web/wordmark.svg (brand/mark/wordmark.svg), not upstream's 500x94 one.
  await expect(page.locator('svg[viewBox="0 0 2548 752"][aria-label="Dablo"]').first()).toBeVisible();
  await expect(page.locator('svg[viewBox="0 0 500 94"]')).toHaveCount(0);
  await shot(page, testInfo, "login-wordmark");
});

test("no Admin Panel entry in any context menu", async ({ browser, baseURL }, testInfo) => {
  const a = await newUser(browser, baseURL, "rm-a");
  const b = await newUser(browser, baseURL, "rm-b");
  try {
    const page = a.page;
    const api = await apiAs(page);

    // Setup: friend, a server with a text channel and a message.
    await makeFriends(a.page, b.page);
    const server = await createServerWithVoiceChannel(page, "menus");
    const channel = await api.post<{ _id: string; name: string }>(`/servers/${server.serverId}/channels`, {
      type: "Text",
      name: "general-e2e",
    });
    const text = `hello-${Date.now().toString(36)}`;
    await api.post(`/channels/${channel._id}/messages`, { content: text });

    // advanced:copy_id on (through Settings > Advanced), so the developer section of every menu renders.
    await openSettings(page, a.creds.username);
    await page.getByText("Advanced", { exact: true }).first().click();
    await clickCheckbox(page, "Show 'copy ID' in context menus");
    await expect(page.getByRole("checkbox", { name: "Show 'copy ID' in context menus" })).toBeChecked();
    // The client writes settings to IndexedDB after a 1200 ms debounce; the steps below
    // reload the page, so wait for the persisted value instead of sleeping.
    await waitForSettingPersisted(page, a.id, "advanced:copy_id", true);
    await closeSettings(page);

    const menuFor = async (label: string, open: () => Promise<void>) => {
      await open();
      const menu = page.locator("#floating");
      await expect(menu.getByText(/^copy .*\bid$/i).first(), `${label}: menu did not open`).toBeVisible();
      await expect(page.getByText("Admin Panel"), `${label} menu has Admin Panel`).toHaveCount(0);
      if (label === "user") await shot(page, testInfo, "context-menu-user");
      await page.keyboard.press("Escape");
      await page.mouse.move(700, 300); // dismiss rail tooltips that would cover the next target
      await expect(menu.getByText(/^copy .*\bid$/i)).toHaveCount(0);
    };

    // user: a friend's row on /friends
    await menuFor("user", async () => {
      await page.goto("/friends");
      await railTab(page, "all").click();
      const row = page.getByRole("listitem").filter({ hasText: b.creds.username });
      await expect(row).toBeVisible({ timeout: 30_000 });
      await row.click({ button: "right" });
    });

    await page.goto(`/server/${server.serverId}/channel/${channel._id}`);
    await expect(page.getByText(text)).toBeVisible({ timeout: 30_000 });

    // member: the user's entry in the member list (right-hand column; the same name
    // also labels their message, so take the match furthest to the right)
    await menuFor("member", async () => {
      const matches = page.getByText(a.creds.username, { exact: true });
      await expect(matches.first()).toBeVisible();
      let best = matches.first();
      let bestX = -1;
      for (const candidate of await matches.all()) {
        const box = await candidate.boundingBox();
        if (box && box.x > bestX) {
          bestX = box.x;
          best = candidate;
        }
      }
      await best.click({ button: "right" });
    });

    // server: its entry in the rail (tooltip aria-label is the server name)
    await menuFor("server", async () => {
      const name = (await api.get<{ name: string }>(`/servers/${server.serverId}`)).name;
      await page.locator(`[aria-label="${name}"]`).first().click({ button: "right" });
    });

    // channel: its sidebar entry
    await menuFor("channel", async () => {
      await page.getByText("general-e2e", { exact: true }).first().click({ button: "right" });
    });

    // message
    await menuFor("message", async () => {
      await page.getByText(text).first().click({ button: "right" });
    });
  } finally {
    await closeAll([a.page, b.page]);
  }
});
