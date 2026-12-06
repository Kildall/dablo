import { describe, expect, test, vi } from "vitest";

import { createSubmitGuard } from "./submitGuard";

/** A task that settles when told to */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createSubmitGuard", () => {
  test("a second call while one is in flight is dropped", async () => {
    const busy: boolean[] = [];
    const run = createSubmitGuard((b) => busy.push(b));
    const first = deferred();
    const task = vi.fn(() => first.promise);

    const a = run(task);
    const b = run(task);
    expect(task).toHaveBeenCalledTimes(1);
    expect(busy).toEqual([true]);

    first.resolve();
    await Promise.all([a, b]);
    expect(busy).toEqual([true, false]);
  });

  test("it can run again once the task has settled", async () => {
    const run = createSubmitGuard(() => {});
    const task = vi.fn(async () => {});
    await run(task);
    await run(task);
    expect(task).toHaveBeenCalledTimes(2);
  });

  test("a failing task re-enables it", async () => {
    const busy: boolean[] = [];
    const run = createSubmitGuard((b) => busy.push(b));
    const first = deferred();

    const a = run(() => first.promise);
    first.reject(new Error("nope"));
    await expect(a).rejects.toThrow("nope");
    expect(busy).toEqual([true, false]);

    const task = vi.fn(async () => {});
    await run(task);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
