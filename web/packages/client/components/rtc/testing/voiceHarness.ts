import { createRoot } from "solid-js";
import { vi } from "vitest";

import type { TypeVoice } from "@revolt/state/stores/Voice";

import { Voice } from "../state";
import { FakeRoom } from "./fakeLivekit";

/**
 * Voice state built by these helpers, which are for tests only: the test file
 * mocks "livekit-client" with `livekitClientMock`, stubs the other modules
 * `../state` imports and uses fake timers, as `../reconnect.test.ts` does
 */
export type VoiceState = Voice;

/**
 * Voice settings, `micOn: true, deafen: false` unless overridden
 */
export const settingsWith = (overrides: Partial<TypeVoice> = {}) => ({
  echoCancellation: true,
  autoGainControl: true,
  noiseSupression: "browser",
  micOn: true,
  deafen: false,
  ...overrides,
});

const createDevice = () => ({
  setWakeLocked: vi.fn(),
  releaseWakeLock: vi.fn(),
});

/**
 * Device stub handed to every voice state created from now on
 */
export let device = createDevice();

/**
 * Hand a fresh device stub to the voice states created from now on
 */
export const resetDevice = () => {
  device = createDevice();
};

/**
 * Sound stub handed to every voice state; clear its calls between tests
 */
export const sound = { playSound: vi.fn() };

/**
 * Modal stub handed to every voice state; clear its calls between tests
 */
export const modals = { openModal: vi.fn() };

/**
 * Voice state with the given settings and stubbed modals, sounds and device
 */
export const createVoice = (settings = settingsWith()) =>
  createRoot(
    () =>
      new Voice(
        settings as never,
        modals as never,
        sound as never,
        device as never,
      ),
  );

/**
 * Channel whose first `joinCall()` settles when `finishJoin()` is called;
 * later calls settle at once. Each call hands out a new token. Every
 * permission is granted unless `havePermission` is given another
 * implementation.
 */
export const channel = (id: string) => {
  let finishJoin = () => {};
  const credentials = (n: number) => ({
    url: `wss://${id}`,
    token: `${id}-${n}`,
  });
  const firstJoin = new Promise<{ url: string; token: string }>((resolve) => {
    finishJoin = () => resolve(credentials(1));
  });

  let joins = 0;
  return {
    id,
    havePermission: vi.fn((_permission: string) => true),
    joinCall: vi.fn((_node: string) => {
      joins += 1;
      return joins === 1 ? firstJoin : Promise.resolve(credentials(joins));
    }),
    finishJoin: () => finishJoin(),
  };
};

export type TestChannel = ReturnType<typeof channel>;

/**
 * Let pending promise callbacks run
 */
export const flush = () => vi.advanceTimersByTimeAsync(0);

/**
 * Voice connected to channel "a", in a single room
 */
export const connectedVoice = async (settings = settingsWith()) => {
  const voice = createVoice(settings);
  const a = channel("a");

  const joining = voice.connect(a as never);
  a.finishJoin();
  await flush();
  FakeRoom.instances[0].completeConnect();
  await joining;

  return voice;
};

/**
 * The room created last
 */
export const latestRoom = () => FakeRoom.instances.at(-1)!;
