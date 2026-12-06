import { chromium, type Browser, type Page } from "@playwright/test";

import {
  createServerWithVoiceChannel,
  expect,
  joinServer,
  joinVoice,
  newClientPage,
  registerUser,
  test as sessionTest,
  type Credentials,
  type CreatedServer,
} from "./session";

/**
 * Client B on a second browser host whose network can be cut for real.
 *
 * The `e2e-peer` compose service (teststack/e2e/peer) is a Playwright browser
 * server on the LAN at 10.0.10.94. Browser-level offline emulation would not
 * do: WebRTC's UDP media bypasses it. Instead the peer drops its own traffic
 * to and from the stack (Caddy .91, LiveKit .92) with iptables, on request
 * over the control bridge `dablotest_e2ectl`, which has no gateway and so
 * stays up during a cut. E2E_PEER is the peer's control address (compose.yaml).
 */

export type NetworkState = "up" | "cut" | "loss" | "refuse";

function peerAddress(): string {
  const peer = process.env.E2E_PEER;
  if (!peer) throw new Error("E2E_PEER is not set: run through teststack/e2e/run.sh");
  return peer;
}

async function control(method: "GET" | "POST", path: string): Promise<NetworkState> {
  const response = await fetch(`http://${peerAddress()}:3001${path}`, { method });
  const body = (await response.json()) as { state?: NetworkState; error?: string };
  if (!response.ok || !body.state) {
    throw new Error(`peer ${method} ${path}: ${response.status} ${body.error ?? JSON.stringify(body)}`);
  }
  return body.state;
}

/** The browser running on the peer host. */
export async function connectPeer(): Promise<Browser> {
  return chromium.connect(`ws://${peerAddress()}:3000/pw`);
}

/** Drop all of the peer's traffic to and from the stack. */
export async function cutNetwork(): Promise<void> {
  await control("POST", "/net/cut");
}

/** Drop `percent` (1-90) of the peer's packets to and from the stack, each direction. */
export async function lossyNetwork(percent: number): Promise<void> {
  await control("POST", `/net/loss?percent=${percent}`);
}

/**
 * Refuse all of the peer's traffic to the stack at once (TCP reset, ICMP
 * unreachable) and drop what comes from it: an outage in which every request
 * fails fast, where a cut makes each one wait for its timeout.
 */
export async function refuseNetwork(): Promise<void> {
  await control("POST", "/net/refuse");
}

/** Remove every rule: the peer's network is back to normal. */
export async function restoreNetwork(): Promise<void> {
  await control("POST", "/net/restore");
}

/** The peer's network as its firewall rules say. */
export async function networkState(): Promise<NetworkState> {
  return control("GET", "/net");
}

export type PeerInCall = {
  /** Client A, local to the runner. */
  a: Page;
  /** Client B, in the browser on the peer host. */
  b: Page;
  ca: Credentials;
  cb: Credentials;
  server: CreatedServer;
};

/**
 * `test` from lib/session.ts plus the `peerInCall` fixture: the same setup as
 * `twoInCall`, but client B runs on the peer. It starts only from an intact
 * network, and teardown always restores the peer's network first, so a failed
 * test cannot leave rules behind for the next one; then a screenshot of each
 * client (client-a.png, client-b.png) and closing, as in `twoInCall`.
 */
export const test = sessionTest.extend<{ peerInCall: PeerInCall }>({
  peerInCall: async ({ browser, baseURL }, use, testInfo) => {
    expect(await networkState(), "the peer's network must be up before a test").toBe("up");
    const pages: { label: string; page: Page }[] = [];
    let peer: Browser | undefined;
    try {
      const a = await newClientPage(browser, baseURL);
      pages.push({ label: "client-a", page: a });
      peer = await connectPeer();
      const b = await newClientPage(peer, baseURL);
      pages.push({ label: "client-b", page: b });
      const ca = await registerUser(a, "caller-a");
      const cb = await registerUser(b, "peer-b");
      const server = await createServerWithVoiceChannel(a, "peer-call");
      await joinServer(b, server.inviteCode);
      await joinVoice(a, server.serverId, server.voiceChannelId);
      await joinVoice(b, server.serverId, server.voiceChannelId);
      await use({ a, b, ca, cb, server });
    } finally {
      try {
        await restoreNetwork();
      } finally {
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
        await peer?.close();
      }
    }
  },
});

export { expect };
