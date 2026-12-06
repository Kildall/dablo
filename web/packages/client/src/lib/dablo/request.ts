import type { API } from "stoat-api";

/**
 * Request a dablo-only route that the generated `stoat-api` route table does
 * not know. `API.req` would drop `params` for such routes, so this reuses the
 * client's own config (base URL and session header) and mirrors the error
 * contract of `API.req`: 204 resolves `null`, a non-OK response rejects with
 * the parsed JSON body when it parses, else the raw text.
 */
export async function requestUntyped<T>(
  api: API,
  method: "GET" | "POST" | "DELETE",
  path: `/${string}`,
  options?: { query?: Record<string, string>; body?: unknown },
): Promise<T> {
  const config = api.config;
  const search = options?.query
    ? new URLSearchParams(options.query).toString()
    : "";
  const url = config.baseURL + path + (search ? `?${search}` : "");

  const hasBody = options?.body !== undefined;
  const response = await fetch(url, {
    method,
    headers: {
      ...(config.headers as Record<string, string>),
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) return null as T;

  const text = await response.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON: keep the raw text
  }

  if (response.ok) return parsed as T;
  throw parsed;
}
