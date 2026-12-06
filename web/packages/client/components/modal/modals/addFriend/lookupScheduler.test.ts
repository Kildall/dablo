import {
  type Mock,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import {
  type LookupState,
  createLookupScheduler,
  isLookupReady,
} from "./lookupScheduler";

type U = { name: string };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("isLookupReady", () => {
  test("needs a non-blank username and a 4 digit tag", () => {
    expect(isLookupReady("alice", "1234")).toBe(true);
    expect(isLookupReady("  ", "1234")).toBe(false);
    expect(isLookupReady("alice", "123")).toBe(false);
    expect(isLookupReady("alice", "12a4")).toBe(false);
    expect(isLookupReady("alice", "12345")).toBe(false);
  });
});

describe("createLookupScheduler", () => {
  let lookup: Mock<(u: string, d: string) => Promise<U | undefined>>;
  let states: LookupState<U>[];
  let s: ReturnType<typeof createLookupScheduler<U>>;

  beforeEach(() => {
    vi.useFakeTimers();
    states = [];
    lookup = vi.fn();
    s = createLookupScheduler<U>({
      lookup: (u, d) => lookup(u, d),
      onState: (state) => states.push(state),
    });
  });

  afterEach(() => {
    s.dispose();
    vi.useRealTimers();
  });

  test("a partial tag never calls lookup", async () => {
    s.update("alice", "12");
    await vi.advanceTimersByTimeAsync(1000);
    expect(lookup).not.toHaveBeenCalled();
    expect(states.at(-1)).toEqual({ status: "idle" });
  });

  test("an empty username never calls lookup", async () => {
    s.update("   ", "1234");
    await vi.advanceTimersByTimeAsync(1000);
    expect(lookup).not.toHaveBeenCalled();
    expect(states.at(-1)).toEqual({ status: "idle" });
  });

  test("typing within the debounce window looks up once, with the last value", async () => {
    lookup.mockResolvedValue({ name: "alice" });
    s.update("alic", "1234");
    await vi.advanceTimersByTimeAsync(100);
    s.update("alice", "1234");
    await vi.advanceTimersByTimeAsync(300);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith("alice", "1234");
    expect(states.at(-1)).toEqual({ status: "found", user: { name: "alice" } });
  });

  test("a slow earlier response does not overwrite a later one", async () => {
    const bobD = deferred<U | undefined>();
    const carolD = deferred<U | undefined>();
    lookup.mockImplementation((u) =>
      u === "bob" ? bobD.promise : carolD.promise,
    );
    const bob = { name: "bob" };
    const carol = { name: "carol" };

    s.update("bob", "1111");
    await vi.advanceTimersByTimeAsync(300);
    s.update("carol", "2222");
    await vi.advanceTimersByTimeAsync(300);
    carolD.resolve(carol);
    bobD.resolve(bob);
    await vi.runAllTimersAsync();
    expect(states.at(-1)).toEqual({ status: "found", user: carol });
  });

  test("an input that stops being ready drops an in-flight result", async () => {
    const d = deferred<U | undefined>();
    lookup.mockReturnValue(d.promise);
    s.update("erin", "4444");
    await vi.advanceTimersByTimeAsync(300);
    s.update("erin", "444");
    d.resolve({ name: "erin" });
    await vi.runAllTimersAsync();
    expect(states.at(-1)).toEqual({ status: "idle" });
  });

  test("undefined becomes not_found", async () => {
    lookup.mockResolvedValue(undefined);
    s.update("zed", "0000");
    await vi.advanceTimersByTimeAsync(300);
    expect(states.at(-1)).toEqual({ status: "not_found" });
  });

  test("a rejection becomes error", async () => {
    const err = new Error("boom");
    lookup.mockRejectedValue(err);
    s.update("zed", "0000");
    await vi.advanceTimersByTimeAsync(300);
    expect(states.at(-1)).toEqual({ status: "error", error: err });
  });

  test("dispose drops an in-flight result", async () => {
    const d = deferred<U | undefined>();
    lookup.mockReturnValue(d.promise);
    s.update("dave", "3333");
    await vi.advanceTimersByTimeAsync(300);
    s.dispose();
    d.resolve({ name: "dave" });
    await vi.runAllTimersAsync();
    expect(states.at(-1)).toEqual({ status: "loading" });
  });
});
