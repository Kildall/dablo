import type { Page } from "@playwright/test";

import { cutNetwork, expect, networkState, restoreNetwork, test } from "../lib/peer";
import { expectMediaFlowing, inboundPackets } from "../lib/rtc";

/**
 * "ok" if the page gets any answer from the API, else "failed". Bounded, because
 * during a cut a request on an open HTTP/2 connection hangs rather than errors.
 */
function apiFromPage(page: Page): Promise<"ok" | "failed"> {
  return page.evaluate(() =>
    fetch("/api/", { cache: "no-store", signal: AbortSignal.timeout(10_000) }).then(
      () => "ok" as const,
      () => "failed" as const,
    ),
  );
}

// Proves the peer's network cut is real: WebRTC media and HTTP both stop, not
// just what a browser's offline emulation would cover. Setup (A local, B on the
// peer host, both in a voice call) is the `peerInCall` fixture in lib/peer.ts.

test("cutting the peer's network stops its media and HTTP until restored", async ({ peerInCall: { b } }) => {
  await expectMediaFlowing(b, "audio");

  await cutNetwork();
  await b.waitForTimeout(3_000);
  const before = await inboundPackets(b, "audio");
  await b.waitForTimeout(5_000);
  const rise = (await inboundPackets(b, "audio")) - before;
  console.log(`[peer] inbound audio during the cut: +${rise} packets in 5 s`);
  expect(rise, "inbound audio packets at B while cut").toBeLessThan(5);
  expect(await apiFromPage(b), "HTTP from B while cut").toBe("failed");
  expect(await networkState()).toBe("cut");

  await restoreNetwork();
  expect(await networkState()).toBe("up");
  await expect.poll(() => apiFromPage(b), { message: "HTTP from B after restore", timeout: 60_000 }).toBe("ok");
});
