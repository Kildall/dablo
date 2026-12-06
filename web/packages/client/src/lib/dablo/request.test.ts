import { API } from "stoat-api";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { requestUntyped } from "./request.js";

const api = new API({
  baseURL: "https://x.invalid/api",
  authentication: { revolt: { token: "tok" } } as never,
});

describe("requestUntyped", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("builds the URL with an encoded query and the session header", async () => {
    await requestUntyped(api, "GET", "/users/lookup", {
      query: { username: "a b", discriminator: "0001" },
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://x.invalid/api/users/lookup?username=a+b&discriminator=0001",
    );
    expect(fetchMock.mock.calls[0][1].headers["X-Session-Token"]).toBe("tok");
  });

  test("adds no question mark without a query", async () => {
    await requestUntyped(api, "GET", "/admin/invites");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://x.invalid/api/admin/invites",
    );
  });

  test("sends a JSON body with content type on POST", async () => {
    await requestUntyped(api, "POST", "/admin/invites", {
      body: { max_uses: 2 },
    });
    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ max_uses: 2 });
  });

  test("resolves the parsed JSON body on success", async () => {
    fetchMock.mockResolvedValue(
      new Response('{"code":"abc"}', { status: 200 }),
    );
    await expect(requestUntyped(api, "GET", "/admin/invites")).resolves.toEqual(
      {
        code: "abc",
      },
    );
  });

  test("resolves null on 204", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(
      requestUntyped(api, "DELETE", "/admin/invites/x"),
    ).resolves.toBeNull();
  });

  test("rejects with the parsed error body", async () => {
    fetchMock.mockResolvedValue(
      new Response('{"type":"NotFound"}', { status: 404 }),
    );
    await expect(requestUntyped(api, "GET", "/users/lookup")).rejects.toEqual({
      type: "NotFound",
    });
  });

  test("rejects with raw text when the body is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("bad gateway", { status: 502 }));
    await expect(requestUntyped(api, "GET", "/x")).rejects.toBe("bad gateway");
  });
});
