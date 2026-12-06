// e2e-peer: a Playwright browser server plus a small HTTP API that cuts or degrades
// this container's own network to the test stack (Caddy .91, LiveKit .92).
// Both listen only on CTL_IP, the address on dablotest_e2ectl: that bridge has no
// gateway and is not the route to the stack, so the runner keeps control during a cut,
// and nothing on the LAN can reach either listener.
//   POST /net/cut                 drop everything to and from the stack
//   POST /net/loss?percent=1..90  drop that share of packets, each direction
//   POST /net/refuse              refuse everything to the stack at once (TCP reset,
//                                 ICMP unreachable) and drop what comes from it: an
//                                 outage that fails fast, where a cut only times out
//   POST /net/restore             remove all rules
//   GET  /net                     {"state":"up"|"cut"|"loss"|"refuse"}, read from the kernel
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";

import { chromium } from "@playwright/test";

const CTL_IP = process.env.CTL_IP;
if (!CTL_IP) throw new Error("CTL_IP is not set");
const STACK = ["10.0.10.91", "10.0.10.92"];
const CHAIN = "E2E_NETCUT";

const exec = promisify(execFile);
const iptables = async (...args) => (await exec("iptables", ["-w", ...args])).stdout;

/** Drop rules (with extra match arguments) for every stack address, both directions. */
async function dropStack(match = []) {
  await iptables("-F", CHAIN);
  for (const ip of STACK) {
    await iptables("-A", CHAIN, "-s", ip, ...match, "-j", "DROP");
    await iptables("-A", CHAIN, "-d", ip, ...match, "-j", "DROP");
  }
}

/** Refuse what goes to the stack so that it fails at once; drop what comes from it. */
async function refuseStack() {
  await iptables("-F", CHAIN);
  for (const ip of STACK) {
    // The kernel's own refusals carry the stack's address as their source and
    // leave through OUTPUT, which also jumps here: let them reach the browser.
    await iptables("-A", CHAIN, "-s", ip, "-p", "tcp", "--tcp-flags", "RST", "RST", "-j", "ACCEPT");
    await iptables("-A", CHAIN, "-s", ip, "-p", "icmp", "-j", "ACCEPT");
    await iptables("-A", CHAIN, "-s", ip, "-j", "DROP");
    await iptables("-A", CHAIN, "-d", ip, "-p", "tcp", "-j", "REJECT", "--reject-with", "tcp-reset");
    await iptables("-A", CHAIN, "-d", ip, "-j", "REJECT", "--reject-with", "icmp-port-unreachable");
  }
}

async function state() {
  const rules = (await iptables("-S", CHAIN)).split("\n").filter((r) => r.startsWith("-A "));
  if (rules.length === 0) return "up";
  if (rules.some((r) => r.includes("REJECT"))) return "refuse";
  return rules.some((r) => r.includes("statistic")) ? "loss" : "cut";
}

// Fresh chain, jumped from INPUT and OUTPUT once, empty: the network starts "up".
await iptables("-N", CHAIN).catch(() => {});
await iptables("-F", CHAIN);
for (const hook of ["INPUT", "OUTPUT"]) {
  await iptables("-C", hook, "-j", CHAIN).catch(() => iptables("-A", hook, "-j", CHAIN));
}

const browserServer = await chromium.launchServer({
  host: CTL_IP,
  port: 3000,
  wsPath: "/pw",
  // Same fake-media flags as the chromium project in playwright.config.ts.
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--auto-select-desktop-capture-source=Entire screen",
  ],
});

const routes = {
  "POST /net/cut": () => dropStack(),
  "POST /net/loss": (url) => {
    const percent = Number(url.searchParams.get("percent"));
    if (!Number.isInteger(percent) || percent < 1 || percent > 90) {
      throw Object.assign(new Error("percent must be an integer from 1 to 90"), { status: 400 });
    }
    return dropStack(["-m", "statistic", "--mode", "random", "--probability", String(percent / 100)]);
  },
  "POST /net/refuse": () => refuseStack(),
  "POST /net/restore": () => iptables("-F", CHAIN),
  "GET /net": () => {},
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://peer");
  const route = routes[`${req.method} ${url.pathname}`];
  let status = 200;
  let body;
  try {
    if (!route) throw Object.assign(new Error("not found"), { status: 404 });
    await route(url);
    body = { state: await state() };
  } catch (error) {
    status = error.status ?? 500;
    body = { error: error.message };
  }
  console.log(`${req.method} ${req.url} -> ${status} ${JSON.stringify(body)}`);
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}).listen(3001, CTL_IP, () => {
  console.log(`browser server ${browserServer.wsEndpoint()}; network control http://${CTL_IP}:3001/net`);
});
