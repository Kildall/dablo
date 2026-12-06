import assert from "node:assert/strict";
import { test } from "node:test";

import type { ImageLike } from "./screenPicker.ts";
import {
  once,
  PickSlot,
  resolvePick,
  THUMBNAIL_SIZE,
  toPickerSources,
} from "./screenPicker.ts";

type Fake = ImageLike & { resizes: { width?: number; height?: number }[] };

function fake(
  data: string,
  opts: { empty?: boolean; ratio?: number } = {},
): Fake {
  const resizes: { width?: number; height?: number }[] = [];
  return {
    resizes,
    isEmpty: () => opts.empty === true,
    getAspectRatio: () => opts.ratio ?? 1,
    resize(o) {
      resizes.push(o);
      return fake(`${data}@${JSON.stringify(o)}`);
    },
    toDataURL: () => data,
  };
}

test("thumbnail size", () => {
  assert.deepEqual(THUMBNAIL_SIZE, { width: 320, height: 180 });
});

test("window with icon and thumbnail", () => {
  const wide = fake("icon-wide", { ratio: 2 });
  const tall = fake("icon-tall", { ratio: 0.5 });
  const out = toPickerSources([
    { id: "window:1:0", name: "A", appIcon: wide, thumbnail: fake("t1") },
    { id: "window:2:0", name: "B", appIcon: tall, thumbnail: fake("t2") },
  ]);
  assert.deepEqual(wide.resizes, [{ width: 256 }]);
  assert.deepEqual(tall.resizes, [{ height: 256 }]);
  assert.deepEqual(out[0], {
    idx: 0,
    name: "A",
    isFullScreen: false,
    image: 'icon-wide@{"width":256}',
    thumbnail: "t1",
  });
  assert.equal(out[1].image, 'icon-tall@{"height":256}');
  assert.equal(out[1].idx, 1);
});

test("screen without icon falls back to the thumbnail", () => {
  const [s] = toPickerSources([
    { id: "screen:0:0", name: "Screen 1", appIcon: null, thumbnail: fake("t") },
  ]);
  assert.equal(s.isFullScreen, true);
  assert.equal(s.image, "t");
  assert.equal(s.thumbnail, "t");
});

test("empty thumbnail is omitted", () => {
  const [s] = toPickerSources([
    { id: "window:1:0", name: "A", thumbnail: fake("t", { empty: true }) },
  ]);
  assert.equal("thumbnail" in s, false);
  assert.equal(s.image, undefined);
});

test("resolvePick", () => {
  assert.deepEqual(resolvePick(1, true, 3), { idx: 1, audio: true });
  assert.deepEqual(resolvePick(0, "yes", 1), { idx: 0, audio: false });
  for (const [i, c] of [
    [-1, 3],
    [3, 3],
    [1.5, 3],
    ["1", 3],
    [NaN, 3],
    [undefined, 3],
    [0, 0],
  ] as const) {
    assert.equal(resolvePick(i, true, c), null);
  }
});

test("once runs only the first call", () => {
  const calls: number[] = [];
  const f = once((n: number) => calls.push(n));
  f(1);
  f(2);
  f(3);
  assert.deepEqual(calls, [1]);
});

test("holding a pick cancels the one before it", () => {
  const slot = new PickSlot();
  const log: string[] = [];
  const a = slot.hold(() => log.push(`a cancelled, held ${a.isHeld()}`));
  assert.equal(a.isHeld(), true);
  const b = slot.hold(() => log.push("b cancelled"));
  assert.deepEqual(log, ["a cancelled, held false"]);
  assert.equal(a.isHeld(), false);
  assert.equal(b.isHeld(), true);
});

test("a released pick is never cancelled", () => {
  const slot = new PickSlot();
  const log: string[] = [];
  const a = slot.hold(() => log.push("a"));
  a.release();
  assert.equal(a.isHeld(), false);
  slot.hold(() => log.push("b"));
  slot.cancel();
  assert.deepEqual(log, ["b"]);
});

test("cancel cancels the held pick once", () => {
  const slot = new PickSlot();
  let cancels = 0;
  const a = slot.hold(() => cancels++);
  slot.cancel();
  slot.cancel();
  assert.equal(cancels, 1);
  assert.equal(a.isHeld(), false);
});

test("releasing a replaced pick leaves the new one held", () => {
  const slot = new PickSlot();
  const log: string[] = [];
  const a = slot.hold(() => log.push("a"));
  const b = slot.hold(() => log.push("b"));
  a.release();
  assert.equal(b.isHeld(), true);
  slot.cancel();
  assert.deepEqual(log, ["a", "b"]);
});
