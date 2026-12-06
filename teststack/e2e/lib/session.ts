import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

import { installRtcCapture, rtcSummary, waitForPeerConnected } from "./rtc";

/**
 * Session helpers driving the real upstream web client
 * (web/packages/client). Selector sources are cited inline as
 * file:line relative to web/packages/client/.
 *
 * Registration, login, joining a server, joining voice and screen sharing go
 * through the UI. Creating the server, voice channel and invite is test setup
 * and goes through the REST API with the session token of the logged-in page.
 *
 * The test database is a copy of real data: every name created here carries a
 * per-run unique suffix, emails use the reserved example.invalid domain, and
 * nothing here reads or changes existing users or servers.
 */

export type Credentials = { email: string; password: string; username: string };
export type CreatedServer = { serverId: string; voiceChannelId: string; inviteCode: string };

const LONG = 60_000;

let sequence = 0;

/** Short suffix, unique per run and per call: base36 time + random + counter. */
export function uniqueSuffix(): string {
  sequence += 1;
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${sequence}`;
}

/** `prefix-suffix`, restricted to [A-Za-z0-9_.-] and at most 32 chars (server RE_USERNAME, 2..32). */
function uniqueName(prefix: string): string {
  const suffix = uniqueSuffix();
  const clean = prefix.replace(/[^A-Za-z0-9_.-]/g, "-").slice(0, 31 - suffix.length);
  return `${clean}-${suffix}`;
}

/** A fresh sign-up address on the reserved example.invalid domain, `e2e-<label>@example.invalid`. */
export function uniqueEmail(label: string = uniqueName("signup")): string {
  return `e2e-${label.toLowerCase()}@example.invalid`;
}

/** A fresh password that passes the server's length and compromised-password checks. */
export function strongPassword(): string {
  return `E2e-${uniqueSuffix()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The input inside an mdui-text-field. The field is a web component whose real
 * <input> lives in an open shadow root; Playwright CSS pierces it. Fields are
 * addressed by name as upstream's own e2e does (e2e/it-works.spec.ts:8-9,16);
 * names come from components/auth/src/flows/Form.tsx:222-229.
 */
function field(scope: Page | Locator, name: string): Locator {
  return scope.locator(`mdui-text-field[name="${name}"]`).locator("input").first();
}

/**
 * Modal dialogs carry no role; the animated wrapper has class "dialog"
 * (components/ui/components/design/Dialog.tsx:85). Filter by title text.
 */
function dialog(page: Page, text: string): Locator {
  return page.locator("div.dialog").filter({ hasText: text });
}

/**
 * The account entry in the server list. It is a Tooltip whose floating
 * directive sets aria-label to the username (src/interface/navigation/servers/
 * ServerList.tsx:300-310, components/ui/directives/floating.ts:232-235).
 */
export function accountEntry(page: Page, username: string): Locator {
  return page.locator(`[aria-label="${username}"]`).first();
}

/** Wait until the app shell is up for `username` (left the /login flows). */
async function waitForApp(page: Page, username: string): Promise<void> {
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: LONG });
  await expect(accountEntry(page, username)).toBeVisible({ timeout: LONG });
}

/**
 * Per-context preparation, before any page loads:
 * - record RTCPeerConnections (lib/rtc.ts);
 * - abort the changelog fetch to changelog.stoat.chat
 *   (components/modal/modals/Changelog.tsx:23, opened on login by
 *   components/client/index.tsx:43-58) so no "What's new" modal covers the UI;
 * - abort the RNNoise worklet download from the self-hosted /rnnoise/ path
 *   (rtc/VoiceProcessor.ts:74-79 -> livekit-rnnoise-processor RNNoiseNode.loadModule)
 *   and, as a guard, from jsdelivr (the upstream default, which must never be
 *   contacted: see noisePage).
 *   Fake devices produce synthetic tones that RNNoise removes, after which
 *   LiveKit's default Opus DTX drops to a few packets per second and the
 *   50-packet bar can't be met. With the worklet unreachable, VoiceProcessor.init
 *   rejects and livekit-client's LocalTrack.setProcessor never swaps the sender
 *   track, so the raw (fake) microphone keeps publishing. Set E2E_ALLOW_RNNOISE=1
 *   to lift only the self-hosted block (the jsdelivr block stays).
 */
export async function prepareContext(context: BrowserContext): Promise<void> {
  await installRtcCapture(context);
  await context.route("https://changelog.stoat.chat/**", (route) => route.abort());
  await context.route("https://cdn.jsdelivr.net/gh/dadadah/livekit-rnnoise-processor*/**", (route) =>
    route.abort(),
  );
  if (!["1", "true"].includes(process.env.E2E_ALLOW_RNNOISE ?? "")) {
    await context.route("**/rnnoise/**", (route) => route.abort());
  }
}

/**
 * Record requests the page makes to cdn.jsdelivr.net (the upstream RNNoise
 * default). Call before navigating; the stack must make none.
 */
export function noisePage(page: Page): { cdnRequests: string[] } {
  const cdnRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "cdn.jsdelivr.net") cdnRequests.push(request.url());
  });
  return { cdnRequests };
}

/**
 * Per-page preparation: dismiss a policy-change modal whenever one blocks an
 * action (components/modal/modals/PolicyChange.tsx:38-42, opened by
 * components/client/index.tsx:60-71), and a changelog modal should one slip
 * through (components/modal/modals/Changelog.tsx:56-62).
 */
export async function preparePage(page: Page): Promise<void> {
  await page.addLocatorHandler(dialog(page, "Review policy changes"), async (d) => {
    await d.getByRole("button", { name: "Acknowledge", exact: true }).click();
  });
  await page.addLocatorHandler(dialog(page, "What's new"), async (d) => {
    await d.getByRole("button", { name: "Close", exact: true }).click();
  });
}

/** A fresh, prepared browser context and page: one independent client. */
export async function newClientPage(browser: Browser, baseURL?: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, serviceWorkers: "block" });
  await prepareContext(context);
  const page = await context.newPage();
  await preparePage(page);
  return page;
}

export type SignupInput = { email: string; password: string; invite?: string };
export type SignupResult = { status: number; type?: string };

/** The sign-up call: POST /auth/account/create (FlowCreate.tsx:81-86, server routes/account/create_account.rs). */
export function isSignupRequest(request: { method(): string; url(): string }): boolean {
  return request.method() === "POST" && new URL(request.url()).pathname.endsWith("/auth/account/create");
}

/**
 * Open /login/create and fill the sign-up form without submitting it: fields
 * "email" and "new-password" (FlowCreate.tsx:105-110) and, only when `invite` is
 * given, "invite". The invite field is rendered only while the server reports
 * features.invite_only (FlowCreate.tsx:112-114) and is required like every field
 * (Form.tsx:221-230).
 */
export async function fillSignupForm(page: Page, input: SignupInput): Promise<void> {
  await page.goto("/login/create");
  await field(page, "email").fill(input.email);
  await field(page, "new-password").fill(input.password);
  if (input.invite !== undefined) await field(page, "invite").fill(input.invite);
}

/**
 * Fill the sign-up form, click "Create account" (FlowCreate.tsx:115-117) and return
 * the POST /auth/account/create response: its status, and the error `type` of a
 * JSON error body ({ type, location }). A success is 204 with no body.
 *
 * On an error the client stays on the form and shows the error under it
 * (Form.tsx:302-307,316-326); on success it logs in and goes to onboarding
 * (FlowCreate.tsx:88-90, see registerUser).
 *
 * The form checks its fields before sending (Form.tsx:279-289), so with
 * features.invite_only and no invite nothing is sent; this throws then.
 */
export async function submitSignup(page: Page, input: SignupInput): Promise<SignupResult> {
  await fillSignupForm(page, input);
  const [response] = await Promise.all([
    page.waitForResponse((r) => isSignupRequest(r.request()), { timeout: LONG }).catch((error: Error) => {
      throw new Error(
        `submitSignup: the form sent no POST /auth/account/create (an empty required field, e.g. the invite under features.invite_only?): ${error.message}`,
        { cause: error },
      );
    }),
    page.getByRole("button", { name: "Create account", exact: true }).click(),
  ]);
  const status = response.status();
  const body = (await response.json().catch(() => null)) as { type?: unknown } | null;
  return typeof body?.type === "string" ? { status, type: body.type } : { status };
}

/**
 * Register a new account through the UI and finish onboarding.
 * `opts.invite` fills the invite field (needed when features.invite_only).
 *
 * Flow (components/auth/src/flows/FlowCreate.tsx): /login/create
 * (src/index.tsx:160) has fields "email" and "new-password" (FlowCreate.tsx:105-111)
 * and a "Create account" submit button (FlowCreate.tsx:115-117). The test stack has
 * no SMTP, so features.email is false (server/crates/delta/src/routes/root.rs:193),
 * the account is verified at creation (server/crates/core/database/src/models/
 * accounts/model.rs:372-402) and the client logs straight in and goes to
 * /login/auth (FlowCreate.tsx:88-90). There the Onboarding state asks for a
 * username: title "Choose a username", field "username", button "Confirm"
 * (components/auth/src/flows/FlowLogin.tsx:123-152).
 */
export async function registerUser(page: Page, name: string, opts: { invite?: string } = {}): Promise<Credentials> {
  const username = uniqueName(name);
  const email = uniqueEmail(username);
  const password = strongPassword();

  const signup = await submitSignup(page, { email, password, invite: opts.invite });
  if (signup.status < 200 || signup.status >= 300) {
    throw new Error(`registerUser: sign-up failed with ${signup.status} ${signup.type ?? ""}`.trimEnd());
  }

  await expect(page.getByText("Choose a username", { exact: true })).toBeVisible({ timeout: LONG });
  await field(page, "username").fill(username);
  await page.getByRole("button", { name: "Confirm", exact: true }).click();

  await waitForApp(page, username);
  return { email, password, username };
}

/**
 * Log in through the UI.
 *
 * Always starts from a signed-out browser: the client keeps its session in
 * IndexedDB (localforage store "global") and mirrors it to localStorage "auth"
 * (components/state/index.tsx:176-180, 277-287), so clearing localStorage alone
 * does not sign out. This loads a blank same-origin page (served by a route, so
 * the app does not hold the database open), wipes localStorage, sessionStorage
 * and every IndexedDB database of the origin, then logs in at /login with
 * fields "email" and "password" and the "Log in" submit button
 * (components/auth/src/flows/FlowLogin.tsx:62-79).
 */
export async function login(page: Page, creds: Credentials): Promise<void> {
  const blank = "**/__e2e__/blank";
  await page.route(blank, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>e2e</title>" }),
  );
  try {
    await page.goto("/__e2e__/blank");
    await page.evaluate(async () => {
      localStorage.clear();
      sessionStorage.clear();
      const names = new Set<string>(["localforage"]);
      try {
        for (const info of await indexedDB.databases()) if (info.name) names.add(info.name);
      } catch {
        // indexedDB.databases() missing: the default localforage name still goes
      }
      await Promise.all(
        [...names].map(
          (name) =>
            new Promise<void>((resolve) => {
              const request = indexedDB.deleteDatabase(name);
              request.onsuccess = () => resolve();
              request.onerror = () => resolve();
              request.onblocked = () => resolve();
            }),
        ),
      );
    });
  } finally {
    await page.unroute(blank);
  }

  await page.goto("/login");
  const form = page.locator("form").filter({ has: page.locator('mdui-text-field[name="email"]') });
  await field(form, "email").fill(creds.email);
  await field(form, "password").fill(creds.password);
  await form.getByRole("button", { name: "Log in", exact: true }).click();
  await waitForApp(page, creds.username);
}

/**
 * Open the account menu from the server list, which shows the display name and
 * username#discriminator as text (src/interface/navigation/servers/UserMenu.tsx:118-133).
 * The username is not otherwise rendered as text on the home screen.
 */
export async function openAccountMenu(page: Page, username: string): Promise<void> {
  await accountEntry(page, username).click();
}

/**
 * Session token of the logged-in page. Auth state is written to localStorage
 * "auth" without delay (components/state/index.tsx:54,176-180) with shape
 * { session: { token } } (components/state/stores/Auth.ts:7-23).
 */
export async function sessionToken(page: Page): Promise<string> {
  const handle = await page.waitForFunction(
    () => {
      try {
        const auth = JSON.parse(localStorage.getItem("auth") ?? "null") as {
          session?: { token?: string };
        } | null;
        return auth?.session?.token ?? null;
      } catch {
        return null;
      }
    },
    undefined,
    { timeout: 15_000 },
  );
  return (await handle.jsonValue()) as string;
}

async function apiPost<T>(page: Page, token: string, path: string, data: unknown): Promise<T> {
  const response = await page.request.post(`/api${path}`, {
    headers: { "x-session-token": token },
    data,
  });
  if (!response.ok()) {
    throw new Error(`POST /api${path} failed: ${response.status()} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

/**
 * Setup through the REST API as the page's user (header x-session-token):
 * - POST /servers/create {name} -> { server: { _id } }
 *   (server/crates/delta/src/routes/servers/server_create.rs:14, models v0/servers.rs:206-211)
 * - POST /servers/:id/channels {type: "Voice", name} -> a TextChannel with voice
 *   (servers/channel_create.rs:18, core/database/src/models/channels/model.rs:219-229);
 *   the same call the UI's create-channel modal makes (components/modal/modals/CreateChannel.tsx:28-31)
 * - POST /channels/:id/invites {} -> { _id: code } (channels/invite_create.rs:21, models v0/channel_invites.rs:9-12)
 */
export async function createServerWithVoiceChannel(page: Page, name: string): Promise<CreatedServer> {
  const token = await sessionToken(page);
  const created = await apiPost<{ server: { _id: string } }>(page, token, "/servers/create", {
    name: uniqueName(name),
  });
  const serverId = created.server._id;
  const channel = await apiPost<{ _id: string }>(page, token, `/servers/${serverId}/channels`, {
    type: "Voice",
    name: uniqueName("voice"),
  });
  const invite = await apiPost<{ _id: string }>(page, token, `/channels/${channel._id}/invites`, {});
  return { serverId, voiceChannelId: channel._id, inviteCode: invite._id };
}

/**
 * Join a server through the UI: /invite/:code (src/index.tsx:174) opens the
 * invite modal (src/index.tsx:77-94), whose body asks "Would you like to join?"
 * and whose "Join" action joins and navigates to the server
 * (components/modal/modals/Invite.tsx:20-26,48-64,79-83).
 */
export async function joinServer(page: Page, inviteCode: string): Promise<void> {
  await page.goto(`/invite/${inviteCode}`);
  const invite = dialog(page, "Would you like to join?");
  await expect(invite).toBeVisible({ timeout: LONG });
  await invite.getByRole("button", { name: "Join", exact: true }).click();
  await page.waitForURL(/\/server\/[^/]+/, { timeout: LONG });
}

/**
 * A call status text ("Connected" ...) inside the call card, which renders in
 * the #floating portal; scoping keeps same-worded text elsewhere from matching.
 */
export function callStatus(page: Page, text: "Connected" | "Reconnecting" | "Disconnected"): Locator {
  return page.locator("#floating").getByText(text, { exact: true });
}

/**
 * Join a voice channel through the UI. A voice-capable channel renders the call
 * card (src/interface/channels/text/TextChannel.tsx:78-79,205-221); while not in a
 * call its preview reads "Join the voice channel" and connects on click
 * (components/ui/components/features/voice/callCard/VoiceCallCardPreview.tsx:38,48-53).
 * In the call the actions show an "End call" button (aria-label from its tooltip,
 * VoiceCallCardActions.tsx:147-159 + floating.ts:232) and the status reads
 * "Connected" once LiveKit's room is up (VoiceCallCardStatus.tsx:25-29, which
 * fades the text out after 5 s, hence toBeAttached; rtc/state.tsx:255-256).
 */
export async function joinVoice(page: Page, serverId: string, channelId: string): Promise<void> {
  await page.goto(`/server/${serverId}/channel/${channelId}`);
  const join = page.getByText("Join the voice channel", { exact: true }).first();
  await expect(join).toBeVisible({ timeout: LONG });
  await join.click();
  await expect(page.getByRole("button", { name: "End call" }).first()).toBeVisible({ timeout: 30_000 });
  try {
    await expect(
      callStatus(page, "Connected"),
      "voice call could not be established: the call card never reported Connected",
    ).toBeAttached({ timeout: 30_000 });
    await waitForPeerConnected(page);
  } catch (error) {
    throw new Error(`joinVoice: ${(error as Error).message}\nRTC state: ${await rtcSummary(page)}`, {
      cause: error,
    });
  }
}

/**
 * Start a screen share through the call UI: the "Share screen" button
 * (aria-label from its tooltip, VoiceCallCardActions.tsx:121-146 + floating.ts:232).
 * With video limits above 1080p the client asks for quality first and pauses the
 * upstream until confirmed (rtc/state.tsx:603-635): dialog "Screen Share Settings"
 * with a "Go" action (components/modal/modals/ScreenShareSettings.tsx:53-62).
 */
export async function startScreenShare(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Share screen" }).first().click();
  const settings = dialog(page, "Screen Share Settings");
  const asked = await settings.waitFor({ timeout: 15_000 }).then(
    () => true,
    () => false,
  );
  if (asked) {
    await settings.getByRole("button", { name: "Go", exact: true }).click();
    await expect(settings).toHaveCount(0);
  }
}

/**
 * Watch a remote screen share. Its tile appears once the sharer's upstream is
 * unmuted; tiles have no role or label, so this uses the structural class
 * "vc_tile group" that only screen-share tiles get (callCard/ParticipantTile.tsx:87-97).
 * Video is subscribed only while its <video> is >= 80% visible
 * (solid-livekit-components VideoTrack.tsx:45-70, manageSubscription in
 * ParticipantTile.tsx:128-135), so the tile is brought into view and clicked,
 * which focuses it as the large tile (ParticipantTile.tsx:97, VoiceCallCardActiveRoom.tsx:189-202).
 */
export async function watchScreenShare(page: Page): Promise<void> {
  const tile = page.locator(".vc_tile.group").first();
  await expect(tile).toBeVisible({ timeout: 30_000 });
  await tile.scrollIntoViewIfNeeded();
  await tile.click();
}

export type TwoInCall = {
  a: Page;
  b: Page;
  ca: Credentials;
  cb: Credentials;
  server: CreatedServer;
};

/**
 * `test` with prepared default context/page and the `twoInCall` fixture:
 * two independent clients (separate contexts), freshly registered, both in the
 * voice channel of a new server owned by A. On teardown a screenshot of each
 * client is written to the test's output directory (client-a.png, client-b.png).
 */
export const test = base.extend<{ twoInCall: TwoInCall }>({
  context: async ({ context }, use) => {
    await prepareContext(context);
    await use(context);
  },
  page: async ({ page }, use) => {
    await preparePage(page);
    await use(page);
  },
  twoInCall: async ({ browser, baseURL }, use, testInfo) => {
    const pages: { label: string; page: Page }[] = [];
    try {
      const a = await newClientPage(browser, baseURL);
      pages.push({ label: "client-a", page: a });
      const b = await newClientPage(browser, baseURL);
      pages.push({ label: "client-b", page: b });
      const ca = await registerUser(a, "caller-a");
      const cb = await registerUser(b, "caller-b");
      const server = await createServerWithVoiceChannel(a, "call-smoke");
      await joinServer(b, server.inviteCode);
      await joinVoice(a, server.serverId, server.voiceChannelId);
      await joinVoice(b, server.serverId, server.voiceChannelId);
      await use({ a, b, ca, cb, server });
    } finally {
      // Each client is captured and closed on its own: a failure for one (or a
      // client that was never created) must not leak the other.
      await Promise.allSettled(
        pages.map(async ({ label, page }) => {
          try {
            const path = testInfo.outputPath(`${label}.png`);
            await page.screenshot({ path });
            await testInfo.attach(label, { path, contentType: "image/png" });
          } catch {
            // no screenshot of a page that is already gone
          }
          await page.context().close();
        }),
      );
    }
  },
});

export { expect };
