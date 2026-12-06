import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export type Stub = {
  /** `http://127.0.0.1:<port>/` */
  url: string;
  /** `http://127.0.0.1:<port>` */
  origin: string;
  /** every request seen, as `METHOD /path?query` */
  requests: string[];
  close(): Promise<void>;
};

const FRAME_PAGE = `<!doctype html><title>stub frame</title><script>
(async () => {
  const report = { notification: Notification.permission, media: "" };
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    report.media = "ok";
  } catch (e) {
    report.media = "err:" + (e && e.name);
  }
  parent.postMessage(report, "*");
})();
</script>`;

function mainPage(port: number): string {
  return `<!doctype html><html><head><title>stub chat ${port}</title></head><body>
<a id="away" href="https://example.invalid/">away</a>
<button id="share">share</button>
<script>
window.__share = "";
// every share result, in the order the requests settled
window.__shares = [];
window.__frame = null;
document.getElementById("share").addEventListener("click", async () => {
  let result;
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true });
    result = "ok:" + s.getVideoTracks().length;
    s.getTracks().forEach((t) => t.stop());
  } catch (e) {
    result = "err:" + (e && e.name);
  }
  window.__share = result;
  window.__shares.push(result);
});
window.addEventListener("message", (e) => { window.__frame = e.data; });
const embed = new URLSearchParams(location.search).get("embed");
if (embed) {
  const f = document.createElement("iframe");
  // delegate the features, so a denial comes from the app, not Permissions Policy
  f.allow = "microphone; camera; display-capture";
  f.src = embed + "/frame";
  document.body.append(f);
}
</script></body></html>`;
}

/**
 * `port` listens on a given port (a server that comes back); `apiRoot` makes
 * the stub an API host: its configuration is at `/`, and `/api/` is a 404.
 */
export async function startStub(
  opts: { app?: string; revolt?: string; port?: number; apiRoot?: boolean } = {},
): Promise<Stub> {
  const requests: string[] = [];
  let port = 0;
  const server: Server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    const path = (req.url ?? "/").split("?")[0];
    const isApi = path === "/api/" || path === "/api";
    if (opts.apiRoot && isApi) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ type: "NotFound" }));
    } else if (req.method === "GET" && (opts.apiRoot ? path === "/" : isApi)) {
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(
        JSON.stringify({
          revolt: opts.revolt ?? "0.16.5",
          features: {},
          ws: `ws://127.0.0.1:${port}/ws`,
          app: opts.app ?? `http://127.0.0.1:${port}/`,
        }),
      );
    } else if (req.method === "GET" && path === "/go") {
      // a redirect from the server's own origin to wherever ?to= says
      const to = new URL(req.url ?? "/", "http://stub.invalid").searchParams.get("to") ?? "/";
      res.writeHead(302, { location: to });
      res.end();
    } else if (req.method === "GET" && path === "/frame") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(FRAME_PAGE);
    } else {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(mainPage(port));
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port ?? 0, "127.0.0.1", resolve);
  });
  port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}/`,
    origin: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
