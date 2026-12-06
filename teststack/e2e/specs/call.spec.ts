import { expectAudible, expectMediaFlowing } from "../lib/rtc";
import { startScreenShare, test, watchScreenShare } from "../lib/session";

// Setup (two fresh users, a new server with a voice channel, both clients in
// the call) is the `twoInCall` fixture in lib/session.ts.

test("two clients in a voice channel receive each other's audio", async ({ twoInCall: { a, b } }) => {
  await expectMediaFlowing(a, "audio");
  await expectMediaFlowing(b, "audio");
  await expectAudible(a);
  await expectAudible(b);
});

test.describe("screen share", () => {
  // Function form so the skip happens before the expensive fixture runs.
  test.skip(({ browserName }) => browserName !== "chromium", "fake screen capture is Chromium-only");

  test("a screen share from one client arrives as video at the other", async ({ twoInCall: { a, b } }) => {
    await startScreenShare(a);
    await watchScreenShare(b);
    await expectMediaFlowing(b, "video");
  });
});
