// Task 3: runs every brand rule on a scratch copy of the real client (the web root
// comes from BRAND_WEB_ROOT; `scripts/dev/pi-brand.sh test` sets it) and checks
// that no Stoat-run site is left in displayed code.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyRules } from "../engine.mjs";
import rules from "../rules/index.mjs";

const WEB = process.env.BRAND_WEB_ROOT;
const skip = !WEB && "BRAND_WEB_ROOT is not set (run via scripts/dev/pi-brand.sh test)";
const CLIENT = "packages/client";
const DABLO = "https://github.com/Kildall/dablo";

// Stoat-run sites. stt.gg / stoat.gg are Stoat's invite and blog domains.
const NEEDLES = ["stoat.chat", "revolt.wtf", "stoatchat", "ko-fi.com", "bsky.app", "stt.gg", "stoat.gg"];

// Components the rules unmount. Their files stay on disk (the layer never deletes),
// so the scan allows their literals and a separate test proves nothing imports them.
const UNMOUNTED = {
  "src/AndroidNag.tsx": "AndroidNag",
  "components/auth/src/AppUpsell.tsx": "AppUpsell",
  "src/interface/Discover.tsx": "Discover",
};

// Literals that may stay. `text` must appear on the matching line; every entry
// must still match something, so the list cannot go stale silently.
const ALLOW = [
  { file: "src/lib/Client.ts", text: '"https://stoat.chat/api"', reason: "API client default, overridden by the instance configuration" },
  { file: "src/lib/Client.ts", text: '"wss://stoat.chat/events"', reason: "websocket default, overridden by the instance configuration" },
  { file: "components/common/lib/env.ts", text: 'STOAT_HOST = "stoat.chat"', reason: "host identifier behind instance.isStoat, never displayed" },
  { file: "components/common/lib/env.ts", text: '"https://api.stoat.chat"', reason: "API default when VITE_API_URL is unset; Dablo sets it" },
  { file: "components/common/lib/env.ts", text: '"api.stoat.chat"', reason: "host normalisation list, never displayed" },
  { file: "components/common/lib/env.ts", text: '"beta.stoat.chat"', reason: "host normalisation list, never displayed" },
  { file: "components/common/lib/env.ts", text: '"https://stoat.chat/api"', reason: "official-API detection list, never displayed" },
  { file: "components/common/lib/env.ts", text: '"https://beta.stoat.chat/api"', reason: "official-API detection list, never displayed" },
  { file: "components/common/lib/env.ts", text: '"canary-api.stoat.chat"', reason: "official-API detection list, never displayed" },
  { file: "components/markdown/emoji/UnicodeEmoji.tsx", text: "https://static.stoat.chat/emoji/", reason: "emoji image CDN, not a link" },
  { file: "components/markdown/plugins/anchors.tsx", text: "stoat.chat", reason: "origins treated as in-app links (rewritten to this instance), not displayed" },
  { file: "components/markdown/plugins/anchors.tsx", text: '"https://stt.gg"', reason: "old invite links in messages are rewritten to this instance" },
  { file: "components/modal/modals/JoinServer.tsx", text: "RE_INVITE_URL", reason: "invite-link parser regex, not displayed" },
  { file: "components/modal/modals/CreateInvite.tsx", text: "https://stt.gg/", reason: "only when instance.isStoat (false on Dablo)" },
  { file: "components/ui/components/design/LoadingScreen.tsx", text: '"https://status.stoat.chat"', reason: "incident notice, only when isStoat" },
  { file: "components/ui/components/design/LoadingScreen.tsx", text: '"https://stoat.chat/-/status"', reason: "status API, only queried when isStoat" },
  { file: "components/modal/modals/Changelog.tsx", text: "https://changelog.stoat.chat/", reason: "fetched only by the isStoat-gated popup (wording/changelog-popup)" },
  { file: "components/auth/src/flows/FlowCreate.tsx", text: '"insert@stoat.chat"', reason: "dev-only mock submission (import.meta.env.DEV)" },
  { file: "src/AndroidNag.tsx", text: "stoat.chat", reason: "unmounted (wording/android-nag-*); hostname check" },
  { file: "components/auth/src/AppUpsell.tsx", text: '"https://stoat.chat/download"', reason: "unmounted (wording/auth-upsell-*)" },
  { file: "src/interface/Discover.tsx", text: "https://stt.gg", reason: "unmounted (wording/discover-*)" },
];

// Texts the wording table removes; none may remain in mounted code.
const REMOVED_TEXTS = [
  "Join the Dablo Lounge",
  "Go to the Dablo Lounge",
  "Donate to Dablo",
  "Discover Dablo",
  "Dablo Founder",
  "Dablo Developer",
  "Donated to Dablo",
  "Helped translate Dablo",
  "Contribute a language",
  "Developer Documentation",
  "Dablo Mail",
  "Community Guidelines",
  "Privacy policy",
  "What's New",
  "this support article",
];

let root;
// Built once: copying the client and applying every rule takes a few seconds.
function branded() {
  if (!root) {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "wording-"));
    fs.cpSync(path.join(WEB, CLIENT), path.join(root, CLIENT), {
      recursive: true,
      filter: (src) => path.basename(src) !== "node_modules",
    });
    applyRules(root, rules);
  }
  return root;
}

function sources() {
  const base = path.join(branded(), CLIENT);
  return ["src", "components"]
    .flatMap((d) => fs.globSync(`${d}/**/*.{ts,tsx}`, { cwd: base }))
    .sort()
    .map((rel) => ({ rel, text: fs.readFileSync(path.join(base, rel), "utf8") }));
}

// Lines of code with comments removed. Good enough for prettier-formatted code:
// block comments are recognised where a line starts with `/*` or `{/*`, line
// comments where `//` follows whitespace or starts the line (so `https://` stays).
function codeLines(text) {
  const out = [];
  let inBlock = false;
  text.split("\n").forEach((line, i) => {
    let code = line;
    if (inBlock) {
      const end = code.indexOf("*/");
      if (end === -1) return;
      code = code.slice(end + 2);
      inBlock = false;
    } else if (/^\s*\{?\s*\/\*/.test(code)) {
      const start = code.indexOf("/*");
      const end = code.indexOf("*/", start + 2);
      if (end === -1) {
        inBlock = true;
        return;
      }
      code = code.slice(end + 2);
    }
    code = code.replace(/(^|\s)\/\/.*$/, "$1");
    if (code.trim()) out.push({ line: i + 1, code });
  });
  return out;
}

test("no Stoat-run site in client code outside the allow-list", { skip }, () => {
  const used = new Set();
  const findings = [];
  for (const { rel, text } of sources()) {
    for (const { line, code } of codeLines(text)) {
      if (!NEEDLES.some((n) => code.includes(n))) continue;
      const allowed = ALLOW.find((a) => a.file === rel && code.includes(a.text));
      if (allowed) used.add(allowed);
      else findings.push(`${CLIENT}/${rel}:${line}: ${code.trim()}`);
    }
  }
  assert.deepEqual(findings, [], `Stoat-run sites left:\n${findings.join("\n")}`);
  const stale = ALLOW.filter((a) => !used.has(a)).map((a) => `${a.file}: ${a.text}`);
  assert.deepEqual(stale, [], `allow-list entries that match nothing:\n${stale.join("\n")}`);
});

test("unmounted components are imported nowhere", { skip }, () => {
  const names = Object.values(UNMOUNTED).join("|");
  const re = new RegExp(`(?:from\\s+|import\\(\\s*)["'][^"']*/(?:${names})["']`);
  const importers = sources()
    .filter(({ text }) => re.test(text))
    .map(({ rel }) => rel);
  assert.deepEqual(importers, []);
});

test("removed texts are gone from mounted code", { skip }, () => {
  const left = [];
  for (const { rel, text } of sources()) {
    if (rel in UNMOUNTED) continue;
    for (const t of REMOVED_TEXTS) if (text.includes(t)) left.push(`${rel}: ${t}`);
  }
  assert.deepEqual(left, []);
});

test("feedback, source code and login footer point at Dablo's repository", { skip }, () => {
  const file = (rel) => sources().find((s) => s.rel === rel).text;
  const feedback = file("components/app/interface/settings/user/Feedback.tsx");
  assert.equal(feedback.split(`href="${DABLO}/issues"`).length - 1, 3);
  assert.ok(file("components/app/interface/settings/UserSettings.tsx").includes(`href: "${DABLO}",`));
  assert.ok(file("components/auth/src/AuthPage.tsx").includes(`href="${DABLO}"`));
});

test("desktop settings: no Discord presence toggle, the other toggles stay", { skip }, () => {
  const native = sources().find((s) => s.rel === "components/app/interface/settings/user/Native.tsx").text;
  assert.ok(!native.includes('          "discordRpc",\n'), "the discordRpc CheckboxButton is still there");
  assert.ok(!native.includes("Discord RPC"));
  assert.ok(!native.includes("Discord rich presence"));
  for (const key of ["minimiseToTray", "customFrame", "spellchecker", "hardwareAcceleration"]) {
    assert.ok(native.includes(`          "${key}",\n`), key);
  }
});

test("Stoat-team badges are hidden, other badges stay", { skip }, () => {
  const badges = sources().find((s) => s.rel.endsWith("profiles/ProfileBadges.tsx")).text;
  for (const b of ["Founder", "Developer", "Supporter", "Translator"]) {
    assert.ok(!badges.includes(`when={props.user.badges & UserBadges.${b}}`), b);
  }
  assert.ok(badges.includes("when={props.user.badges & UserBadges.EarlyAdopter}"));
  // the card must not render empty for someone with only hidden badges
  assert.ok(!badges.includes("<Show when={props.user.badges}>"));
});

test("server settings: no Discover entry, the other entries stay", { skip }, () => {
  const settings = sources().find((s) => s.rel === "components/app/interface/settings/ServerSettings.tsx").text;
  assert.ok(!settings.includes('id: "discover",'), "the Discover entry is still listed");
  assert.ok(!settings.includes("<Trans>Discover</Trans>"));
  for (const id of ["overview", "emojis", "roles", "invites", "bans"]) {
    assert.ok(settings.includes(`id: "${id}",`), id);
  }
});
