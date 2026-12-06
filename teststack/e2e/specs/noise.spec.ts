import { createServerWithVoiceChannel, expect, joinVoice, noisePage, registerUser, test } from "../lib/session";

/**
 * RNNoise is served by dablo's web image, never by a CDN (plan 3, Task 17).
 *
 * lib/session.ts prepareContext blocks the self-hosted /rnnoise/ path for every
 * other spec (RNNoise would silence the fake microphone's tones) and always
 * blocks jsdelivr; E2E_ALLOW_RNNOISE=1 lifts only the self-hosted block.
 *
 * Path in the client: the mic's localTrackPublished handler sets a
 * VoiceProcessor (rtc/state.tsx); its init calls RNNoiseNode.loadModule with
 * VITE_RNNOISE_WORKLET_CDN_URL (rtc/VoiceProcessor.ts:74-79; the stack sets
 * https://dablo-test.kildall.ar/rnnoise/, teststack/compose.yaml), which adds
 * the module `<url>RNNoiseWorklet.js` and fetches `<url>rnnoise.wasm`; with the
 * default setting noiseSupression "enhanced" (state/stores/Voice.ts default())
 * it then builds `new RNNoiseNode(ctx)`, an AudioWorkletNode for the processor
 * registered as "RNNoiseWorklet" (livekit-rnnoise-processor 3.0.2
 * lib/RNNoiseNode.js; public/rnnoise/RNNoiseWorklet.js registerProcessor). The
 * node throws "WASM not initialized, call loadModule() first" when the WASM is
 * missing.
 *
 * The worklet module fetch shows neither as a Playwright response nor in
 * resource timing, so addModule is recorded (URL, loaded or failed) and the
 * URL's status is fetched separately; the WASM is a normal page fetch.
 */

test.skip(
  !["1", "true"].includes(process.env.E2E_ALLOW_RNNOISE ?? ""),
  "needs E2E_ALLOW_RNNOISE=1 (lib/session.ts blocks /rnnoise/ otherwise)",
);

const HOST = "dablo-test.kildall.ar";
const FILES = ["/rnnoise/RNNoiseWorklet.js", "/rnnoise/rnnoise.wasm"];

test("noise suppression loads from dablo, not a CDN", async ({ page }, testInfo) => {
  // Record the processor name of every AudioWorkletNode. RNNoiseNode extends
  // the global AudioWorkletNode when its module loads, after this script.
  await page.addInitScript(() => {
    const w = window as unknown as { __e2eWorklets?: string[]; AudioWorkletNode?: typeof AudioWorkletNode };
    if (w.__e2eWorklets) return;
    const names: string[] = [];
    w.__e2eWorklets = names;
    const Native = w.AudioWorkletNode;
    if (typeof Native !== "function") return;
    class Recorded extends Native {
      constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
        names.push(name);
        super(context, name, options);
      }
    }
    w.AudioWorkletNode = Recorded;

    // An AudioWorklet module fetch is reported neither as a page response nor
    // in resource timing (seen on the Pi, Chromium): record addModule calls
    // and whether they loaded.
    const modules: { url: string; result: string }[] = [];
    (window as unknown as { __e2eModules: typeof modules }).__e2eModules = modules;
    const addModule = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (this: AudioWorklet, url: string | URL, options?: WorkletOptions) {
      const entry = { url: String(url), result: "pending" };
      modules.push(entry);
      return addModule.call(this, url, options).then(
        () => {
          entry.result = "loaded";
        },
        (error: unknown) => {
          entry.result = `failed: ${String(error)}`;
          throw error;
        },
      );
    };
  });

  const { cdnRequests } = noisePage(page);
  const responses: { url: string; status: number }[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/rnnoise/")) responses.push({ url: url.origin + url.pathname, status: response.status() });
  });
  const console_: string[] = [];
  page.on("console", (message) => console_.push(`${message.type()}: ${message.text()}`));
  page.on("pageerror", (error) => console_.push(`pageerror: ${error.message}`));

  await registerUser(page, "noise");
  const server = await createServerWithVoiceChannel(page, "noise");
  await joinVoice(page, server.serverId, server.voiceChannelId);

  const worklets = () => page.evaluate(() => (window as unknown as { __e2eWorklets?: string[] }).__e2eWorklets ?? []);
  await expect
    .poll(worklets, { message: "an RNNoiseWorklet node should be created", timeout: 30_000 })
    .toContain("RNNoiseWorklet");

  // Both files answered 200 by the stack. A worklet module fetch may not
  // surface as a page response; resource timing (responseStatus) backs it up.
  const timing = await page.evaluate((files) =>
    (performance.getEntriesByType("resource") as (PerformanceResourceTiming & { responseStatus?: number })[])
      .filter((e) => files.some((f) => e.name.split("?")[0].endsWith(f)))
      .map((e) => ({ url: e.name.split("?")[0], status: e.responseStatus ?? 0 })),
  FILES);
  // The worklet module: loaded by the AudioWorklet from the stack, and the
  // stack answers that URL with 200.
  const modules = await page.evaluate(
    () => (window as unknown as { __e2eModules?: { url: string; result: string }[] }).__e2eModules ?? [],
  );
  const worklet = modules.filter((m) => m.url.split("?")[0] === `https://${HOST}${FILES[0]}`);
  expect(worklet.length, `the RNNoise worklet module should be added from ${HOST}: ${JSON.stringify(modules)}`).toBeGreaterThan(0);
  expect(worklet.every((m) => m.result === "loaded"), `worklet module load: ${JSON.stringify(worklet)}`).toBe(true);
  for (const m of modules) expect(new URL(m.url).hostname, `worklet module host: ${m.url}`).toBe(HOST);
  const workletStatus = (await page.request.get(`https://${HOST}${FILES[0]}`)).status();
  responses.push({ url: `https://${HOST}${FILES[0]}`, status: workletStatus });

  for (const file of FILES) {
    const seen = [...responses, ...timing].filter((r) => r.url === `https://${HOST}${file}`);
    expect(seen.length, `${file} should be fetched from ${HOST} (responses ${JSON.stringify(responses)}, timing ${JSON.stringify(timing)})`).toBeGreaterThan(0);
    expect(
      seen.every((r) => r.status === 200),
      `${file} should answer 200: ${JSON.stringify(seen)}`,
    ).toBe(true);
  }
  // Nothing under /rnnoise/ from anywhere else.
  for (const r of [...responses, ...timing]) {
    expect(new URL(r.url).hostname, `RNNoise file host: ${r.url}`).toBe(HOST);
  }

  expect(cdnRequests, "no request to cdn.jsdelivr.net").toEqual([]);
  expect(
    console_.filter((line) => line.includes("WASM not initialized")),
    "the console must not report an uninitialised WASM",
  ).toEqual([]);

  await testInfo.attach("rnnoise", {
    body: JSON.stringify({ worklets: await worklets(), modules, responses, timing }, null, 2),
    contentType: "application/json",
  });
});
