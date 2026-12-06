import { describe, expect, test } from "vitest";

import type { State } from "..";

import { type TypeVoice, Voice, cleanVolume } from "./Voice";

describe("Voice store: joinOnDoubleClick", () => {
  const store = new Voice({} as State);

  test("is on by default", () => {
    expect(store.default().joinOnDoubleClick).toBe(true);
    expect(store.clean({}).joinOnDoubleClick).toBe(true);
  });

  test("keeps a stored boolean", () => {
    expect(store.clean({ joinOnDoubleClick: false }).joinOnDoubleClick).toBe(
      false,
    );
  });

  test("ignores values that are not booleans", () => {
    expect(
      store.clean({ joinOnDoubleClick: "false" as unknown as boolean })
        .joinOnDoubleClick,
    ).toBe(true);
  });
});

describe("Voice store: stored volumes", () => {
  const clean = (input: unknown) =>
    new Voice({} as State).clean(input as Partial<TypeVoice>);

  test("cleanVolume keeps 0 to 3 and clamps what is outside", () => {
    expect(cleanVolume(0)).toBe(0);
    expect(cleanVolume(1.5)).toBe(1.5);
    expect(cleanVolume(3)).toBe(3);
    expect(cleanVolume(-0.5)).toBe(0);
    expect(cleanVolume(40)).toBe(3);
  });

  test("cleanVolume drops what is not a usable number", () => {
    expect(cleanVolume("1")).toBeUndefined();
    expect(cleanVolume(null)).toBeUndefined();
    expect(cleanVolume(NaN)).toBeUndefined();
    expect(cleanVolume(Infinity)).toBeUndefined();
  });

  test("a stored negative volume is brought back to 0", () => {
    const cleaned = clean({
      inputVolume: -1,
      outputVolume: -0.2,
      userVolumes: { u: -1 },
      screenShareVolumes: { u: -3 },
    });
    expect(cleaned.inputVolume).toBe(0);
    expect(cleaned.outputVolume).toBe(0);
    expect(cleaned.userVolumes).toEqual({ u: 0 });
    expect(cleaned.screenShareVolumes).toEqual({ u: 0 });
  });

  test("a stored volume above the slider's maximum is brought back to 3", () => {
    const cleaned = clean({
      inputVolume: 9,
      outputVolume: 3.5,
      userVolumes: { u: 100, v: 2 },
      screenShareVolumes: { u: 4 },
    });
    expect(cleaned.inputVolume).toBe(3);
    expect(cleaned.outputVolume).toBe(3);
    expect(cleaned.userVolumes).toEqual({ u: 3, v: 2 });
    expect(cleaned.screenShareVolumes).toEqual({ u: 3 });
  });

  test("volumes that are not numbers fall back to the default", () => {
    const cleaned = clean({
      inputVolume: "2",
      outputVolume: NaN,
      userVolumes: { a: "1", b: null, c: NaN, d: 0.5 },
      screenShareVolumes: null,
    });
    expect(cleaned.inputVolume).toBe(1);
    expect(cleaned.outputVolume).toBe(1);
    expect(cleaned.userVolumes).toEqual({ d: 0.5 });
    expect(cleaned.screenShareVolumes).toEqual({});
  });

  test("stored records that are null do not throw", () => {
    const cleaned = clean({
      userVolumes: null,
      userMutes: null,
      screenShareVolumes: null,
      screenShareMutes: null,
    });
    expect(cleaned.userVolumes).toEqual({});
    expect(cleaned.userMutes).toEqual({});
    expect(cleaned.screenShareVolumes).toEqual({});
    expect(cleaned.screenShareMutes).toEqual({});
  });
});
