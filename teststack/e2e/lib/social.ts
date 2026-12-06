import { type APIRequestContext, type Browser, type Locator, type Page, type TestInfo, expect } from "@playwright/test";

import { installFakeNative } from "./fakeNative";
import {
  type Credentials,
  newClientPage,
  openAccountMenu,
  registerUser,
  sessionToken,
} from "./session";

/**
 * Social-scenario helpers: REST access as a logged-in page, friendships and
 * registration that works with or without `invite_only`.
 *
 * REST paths (relative to /api, header x-session-token):
 * - GET  /users/@me, GET /users/:id (field `relationship`)
 * - POST /users/friend {username: "name#tag"}   send a request
 *   (components/modal/modals/AddFriend.tsx:68-71)
 * - PUT  /users/:id/friend                      accept an incoming request
 *   (User.addFriend in @stoat/lib)
 * - GET  /users/lookup?username=&discriminator= (plan 2; src/lib/collections/UserCollection.ts)
 */

export type Api = {
  token: string;
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  del(path: string): Promise<void>;
};

async function parse<T>(method: string, path: string, response: Awaited<ReturnType<Page["request"]["fetch"]>>): Promise<T> {
  if (!response.ok()) {
    throw new Error(`${method} /api${path} failed: ${response.status()} ${await response.text()}`);
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** REST client acting as the user logged in on `page`. */
export async function apiAs(page: Page): Promise<Api> {
  const token = await sessionToken(page);
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const response = await page.request.fetch(`/api${path}`, {
      method,
      headers: { "x-session-token": token },
      ...(body === undefined ? {} : { data: body }),
    });
    return parse<T>(method, path, response);
  };
  return {
    token,
    get: (path) => call("GET", path),
    post: (path, body) => call("POST", path, body),
    put: (path, body) => call("PUT", path, body),
    del: async (path) => {
      await call("DELETE", path);
    },
  };
}

/** The logged-in user (`GET /users/@me`). */
export async function whoAmI(page: Page): Promise<{ id: string; username: string; discriminator: string }> {
  const me = await (await apiAs(page)).get<{ _id: string; username: string; discriminator: string }>("/users/@me");
  return { id: me._id, username: me.username, discriminator: me.discriminator };
}

/** Whether the server demands a registration invite (`features.invite_only` of `GET /api/`). */
export async function inviteOnly(request: APIRequestContext): Promise<boolean> {
  const root = (await (await request.get("/api/")).json()) as { features?: { invite_only?: boolean } };
  return root.features?.invite_only === true;
}

/**
 * Session token of an account, by logging in over the API
 * (POST /auth/session/login -> { token }).
 */
export async function loginToken(request: APIRequestContext, email: string, password: string): Promise<string> {
  const response = await request.post("/api/auth/session/login", {
    data: { email, password, friendly_name: "e2e" },
  });
  if (!response.ok()) throw new Error(`API login failed: ${response.status()}`);
  const body = (await response.json()) as { result?: string; token?: string };
  if (body.result !== "Success" || !body.token) throw new Error(`API login did not succeed: ${body.result}`);
  return body.token;
}

let adminToken: Promise<string> | undefined;

/** Session token of the admin account, logged in once per worker. */
export function adminSession(request: APIRequestContext): Promise<string> {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) {
    return Promise.reject(
      new Error(
        "E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not set but this stack is invite_only: " +
          'run `eval "$(teststack/e2e/make-admin.sh)"` first',
      ),
    );
  }
  adminToken ??= loginToken(request, email, password).catch((error) => {
    adminToken = undefined;
    throw error;
  });
  return adminToken;
}

/**
 * A one-use registration invite code, minted as the admin from E2E_ADMIN_EMAIL /
 * E2E_ADMIN_PASSWORD (`eval "$(teststack/e2e/make-admin.sh)"`).
 */
export async function mintInvite(request: APIRequestContext, maxUses = 1): Promise<string> {
  const token = await adminSession(request);
  const response = await request.post("/api/admin/invites", {
    headers: { "x-session-token": token },
    data: { max_uses: maxUses },
  });
  if (!response.ok()) throw new Error(`POST /api/admin/invites failed: ${response.status()}`);
  return ((await response.json()) as { code: string }).code;
}

/**
 * `registerUser`, preceded by minting a one-use invite when the server is
 * invite_only. Every spec registers through this, so the suite runs either way.
 */
export async function registerFresh(page: Page, name: string): Promise<Credentials> {
  if (await inviteOnly(page.request)) {
    return registerUser(page, name, { invite: await mintInvite(page.request) });
  }
  return registerUser(page, name);
}

/**
 * Make `a` and `b` friends over the API: A sends a request by name#tag, B
 * accepts it.
 */
export async function makeFriends(a: Page, b: Page): Promise<void> {
  const [apiA, apiB, meA, meB] = await Promise.all([apiAs(a), apiAs(b), whoAmI(a), whoAmI(b)]);
  await apiA.post("/users/friend", { username: `${meB.username}#${meB.discriminator}` });
  await apiB.put(`/users/${meA.id}/friend`);
}

/**
 * Whether the server has plan 2's `GET /users/lookup`. Looks the page's own user
 * up: true only on a 200 whose body is that user. A 404 proves nothing: before
 * plan 2 the path falls through to upstream's `GET /users/{target}`, where a
 * missing user is also a 404.
 */
export async function lookupDeployed(page: Page): Promise<boolean> {
  const me = await whoAmI(page);
  const token = await sessionToken(page);
  const response = await page.request.get("/api/users/lookup", {
    headers: { "x-session-token": token },
    params: { username: me.username, discriminator: me.discriminator },
  });
  if (response.status() !== 200) return false;
  const body = (await response.json().catch(() => undefined)) as { _id?: string } | undefined;
  return body?._id === me.id;
}

/**
 * `relationship` of `otherId` as seen by `viewer` (`GET /users/:id`). A stranger
 * is not fetchable at all, so 403 MissingPermission maps to "None"; callers that
 * need to tell "None" from another failure check the status themselves.
 */
export async function relationshipTo(viewer: Page, otherId: string): Promise<string> {
  const token = await sessionToken(viewer);
  const response = await viewer.request.get(`/api/users/${otherId}`, { headers: { "x-session-token": token } });
  // A stranger is not fetchable at all (403 MissingPermission Access): no relationship.
  if (response.status() === 403) return "None";
  return parse<{ relationship: string }>("GET", `/users/${otherId}`, response).then((u) => u.relationship);
}

/**
 * An item of the friends page's navigation rail. Its text content includes the
 * icon ligature, so an exact getByText never matches; address it by value.
 */
export function railTab(page: Page, value: "online" | "all" | "pending" | "blocked"): Locator {
  return page.locator(`mdui-navigation-rail-item[value="${value}"]`);
}

/**
 * Toggle a labelled mdui checkbox. The inner input is covered by the control's
 * icons, so click the host (the dablo Checkbox is an mdui-checkbox).
 */
export async function clickCheckbox(page: Page, label: string): Promise<void> {
  await page.locator("mdui-checkbox").filter({ hasText: label }).click();
}

/** An independent client with a freshly registered user. */
export type Client = { page: Page; creds: Credentials; id: string; tag: string };

/**
 * A new browser context, optionally posing as the desktop shell
 * (lib/fakeNative.ts; `notifications` also stubs a granted Notification), with a freshly registered user (`registerFresh`).
 */
export async function newUser(
  browser: Browser,
  baseURL: string | undefined,
  name: string,
  opts: { native?: boolean; notifications?: boolean } = {},
): Promise<Client> {
  const page = await newClientPage(browser, baseURL);
  if (opts.native) await installFakeNative(page.context(), { notifications: opts.notifications });
  const creds = await registerFresh(page, name);
  const me = await whoAmI(page);
  return { page, creds, id: me.id, tag: me.discriminator };
}

/** Close the contexts of every client (tolerates already closed ones). */
export async function closeAll(clients: Page[]): Promise<void> {
  await Promise.all(clients.map((page) => page.context().close().catch(() => undefined)));
}

/**
 * Modal dialogs carry no role; the animated wrapper has class "dialog"
 * (components/ui/components/design/Dialog.tsx:85). Filter by title text.
 */
export function dialog(page: Page, text: string): Locator {
  return page.locator("div.dialog").filter({ hasText: text });
}

/** The visible snackbar (components/ui/components/design/Snackbar.tsx renders one <mdui-snackbar>). */
export function snackbar(page: Page): Locator {
  return page.locator("mdui-snackbar");
}

/** Write a screenshot into the test's output directory and attach it. */
export async function shot(target: Page | Locator, testInfo: TestInfo, label: string): Promise<string> {
  const path = testInfo.outputPath(`${label}.png`);
  await target.screenshot({ path });
  await testInfo.attach(label, { path, contentType: "image/png" });
  return path;
}

/**
 * Open user settings from the account menu (src/interface/navigation/servers/
 * UserMenu.tsx:118-120: the first menu entry shows the user and opens settings).
 */
export async function openSettings(page: Page, username: string): Promise<void> {
  await openAccountMenu(page, username);
  await page.locator("#floating").getByText(username).first().click();
}

/** Close the settings overlay (the close action rail, components/app/interface/settings/_layout/Content.tsx:50-56). */
export async function closeSettings(page: Page): Promise<void> {
  await page.locator(".close").getByRole("button").first().click();
}

/** Escape a string for use inside a RegExp. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Wait until a user setting has reached disk. The client debounces writes by
 * 1200 ms (components/state/index.tsx:49,188-194, DISK_WRITE_WAIT_MS) into
 * IndexedDB: database "localforage", object store "@<userId>", key "settings"
 * (Settings store key, stores/Settings.ts:130). A reload before that loses the change.
 */
export async function waitForSettingPersisted(
  page: Page,
  userId: string,
  key: string,
  value: unknown,
): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          ({ userId, key }) =>
            new Promise<unknown>((resolve) => {
              const open = indexedDB.open("localforage");
              open.onerror = () => resolve(undefined);
              open.onsuccess = () => {
                const db = open.result;
                const store = `@${userId}`;
                if (!db.objectStoreNames.contains(store)) {
                  db.close();
                  resolve(undefined);
                  return;
                }
                const get = db.transaction(store).objectStore(store).get("settings");
                get.onsuccess = () => {
                  db.close();
                  resolve((get.result as Record<string, unknown> | undefined)?.[key]);
                };
                get.onerror = () => {
                  db.close();
                  resolve(undefined);
                };
              };
            }),
          { userId, key },
        ),
      { message: `setting ${key} never reached IndexedDB`, timeout: 10_000 },
    )
    .toBe(value);
}
