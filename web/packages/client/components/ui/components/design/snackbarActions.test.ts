import { describe, expect, test, vi } from "vitest";

import { resolveSnackbarActions } from "./snackbarActions";

describe("resolveSnackbarActions", () => {
  test("no action -> no buttons", () =>
    expect(resolveSnackbarActions({})).toEqual([]));

  test("one action", () => {
    const onAction = vi.fn();
    const r = resolveSnackbarActions({ action: "Install", onAction });
    expect(r.map((a) => a.label)).toEqual(["Install"]);
    r[0].run();
    expect(onAction).toHaveBeenCalledOnce();
  });

  test("two actions keep primary first and call the right handler", () => {
    const accept = vi.fn(),
      reject = vi.fn();
    const r = resolveSnackbarActions({
      action: "Accept",
      onAction: accept,
      secondaryAction: "Reject",
      onSecondaryAction: reject,
    });
    expect(r.map((a) => a.label)).toEqual(["Accept", "Reject"]);
    r[1].run();
    expect(reject).toHaveBeenCalledOnce();
    expect(accept).not.toHaveBeenCalled();
  });

  test("a secondary action alone is ignored", () =>
    expect(
      resolveSnackbarActions({
        secondaryAction: "Reject",
        onSecondaryAction: vi.fn(),
      }),
    ).toEqual([]));
});
