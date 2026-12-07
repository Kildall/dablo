import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { applyRules } from "../engine.mjs";
import nameRules from "../rules/name.mjs";

const CLIENT = "packages/client";
const CAT = `${CLIENT}/components/i18n/catalogs`;

const EN_PO = `msgid ""
msgstr ""
"Language: en\\n"

#: src/AndroidNag.tsx:56
msgid "Stoat works best as an app"
msgstr "Stoat works best as an app"

#: src/a.tsx:1
msgid ""
"Join Stoat today, "
"it is free"
msgstr ""
"Join Stoat today, "
"it is free"

#~ msgid "Sign into Stoat"
#~ msgstr "Sign into Stoat"

msgid "Stoat.js and stoatchat stay"
msgstr "Stoat.js and stoatchat stay"
`;
const DE_PO = `msgid "Discover Stoat"
msgstr "Entdecke Stoat"
`;
const FR_PO = `msgid "Hello"
msgstr "Bonjour"
`;
const TSX = `import { createStoatWebVariables } from "./stoatWebTheme";
import { Client } from "stoat.js";
import Foo from "@stoat/lib/Stoat";

export function A() {
  const url = "https://stoat.chat/x";
  const lounge = "https://app.stoat.chat/Stoat/x";
  const c = createStoatWebVariables();
  const totp = \`otpauth://totp/Stoat:\${id}?secret=1&issuer=Stoat\`;
  return <Trans>Stoat rocks!</Trans>;
}
// stoatchat and Stoat.js Clients
const t1 = t\`Stoat will start in the system tray.\`;
`;

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "name-"));
  const files = {
    [`${CLIENT}/index.html`]: "<html><head>\n  <title>Stoat</title>\n</head></html>\n",
    [`${CLIENT}/vite.config.ts`]:
      '  manifest: {\n    name: "Stoat",\n    short_name: "Stoat",\n    description: "x",\n  },\n  alias: "@stoat/lib",\n',
    [`${CAT}/en/messages.po`]: EN_PO,
    [`${CAT}/de/messages.po`]: DE_PO,
    [`${CAT}/fr/messages.po`]: FR_PO,
    [`${CLIENT}/src/A.tsx`]: TSX,
    [`${CLIENT}/components/b/B.ts`]: 'export const n = "Stoat";\n',
  };
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  }
  return root;
}
const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");
// The virtual-source rules edit files the fixture does not have; they have their own test.
const fixtureRules = nameRules.filter((r) => !r.id.startsWith("name-virtual-source"));

test("Stoat becomes Dablo in .po msgid and msgstr, all locales", () => {
  const root = fixture();
  applyRules(root, fixtureRules);
  const en = read(root, `${CAT}/en/messages.po`);
  assert.match(en, /msgid "Dablo works best as an app"\nmsgstr "Dablo works best as an app"/);
  assert.match(en, /"Join Dablo today, "\n"it is free"/);
  assert.match(read(root, `${CAT}/de/messages.po`), /msgid "Discover Dablo"\nmsgstr "Entdecke Dablo"/);
  assert.ok(!/Stoat works|Join Stoat/.test(en));
});

test(".po without the word does not throw and is unchanged", () => {
  const root = fixture();
  applyRules(root, fixtureRules);
  assert.equal(read(root, `${CAT}/fr/messages.po`), FR_PO);
});

test(".po keeps msgid/msgstr pairing and comment lines", () => {
  const root = fixture();
  applyRules(root, fixtureRules);
  const en = read(root, `${CAT}/en/messages.po`);
  const count = (s, re) => (s.match(re) ?? []).length;
  for (const f of [EN_PO, en]) {
    assert.equal(count(f, /^msgid /gm), count(f, /^msgstr /gm));
  }
  assert.equal(count(en, /^#: /gm), count(EN_PO, /^#: /gm));
  assert.equal(en.split("\n").length, EN_PO.split("\n").length);
});

test("tsx text and template literals are renamed", () => {
  const root = fixture();
  applyRules(root, fixtureRules);
  const tsx = read(root, `${CLIENT}/src/A.tsx`);
  assert.match(tsx, /<Trans>Dablo rocks!<\/Trans>/);
  assert.match(tsx, /t`Dablo will start in the system tray\.`/);
  assert.match(tsx, /otpauth:\/\/totp\/Dablo:\$\{id\}\?secret=1&issuer=Dablo/);
  assert.equal(read(root, `${CLIENT}/components/b/B.ts`), 'export const n = "Dablo";\n');
});

test("identifiers, imports, URLs and stoat.js stay byte-identical", () => {
  const root = fixture();
  applyRules(root, fixtureRules);
  const tsx = read(root, `${CLIENT}/src/A.tsx`);
  for (const keep of [
    'import { createStoatWebVariables } from "./stoatWebTheme";',
    'import { Client } from "stoat.js";',
    'import Foo from "@stoat/lib/Stoat";',
    'const url = "https://stoat.chat/x";',
    'const lounge = "https://app.stoat.chat/Stoat/x";',
    "const c = createStoatWebVariables();",
    "// stoatchat and Stoat.js Clients",
  ]) {
    assert.ok(tsx.includes(keep), keep);
  }
  assert.match(read(root, `${CAT}/en/messages.po`), /Stoat\.js and stoatchat stay/);
});

test("index.html title and manifest names are Dablo", () => {
  const root = fixture();
  applyRules(root, fixtureRules);
  assert.match(read(root, `${CLIENT}/index.html`), /<title>Dablo<\/title>/);
  const v = read(root, `${CLIENT}/vite.config.ts`);
  assert.match(v, /name: "Dablo",\n\s+short_name: "Dablo",/);
  assert.ok(v.includes('"@stoat/lib"'));
});

// Inflected and old names in translations: name-po-inflected, after name-po-all.
const FI_PO = `msgid ""
msgstr ""
"Last-Translator: X <x@users.noreply.translate.stoat.chat>\\n"
"Language-Team: Finnish <https://translate.stoat.chat/projects/revolt/revolt-for-web/fi/>\\n"

msgid "Give feedback on Stoat"
msgstr "Anna Stoatista palautetta"

msgid "New to Stoat"
msgstr "Uusi Stoatiin"

msgid ""
"Suggest new Stoat features on GitHub at "
"https://github.com/stoatchat/x."
msgstr ""
"Ehdota uusia toimintoja Stoatiin "
"https://github.com/stoatchat/x Stoat.js stoatchat stoat.chat {stoatName}."

msgid "Revolt and Stoat"
msgstr "Revoltot és na stoat, Stoatutvikler; Antistoat"
`;

function poFixture(body) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "name-po-"));
  const rel = `${CAT}/fi/messages.po`;
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
  return { root, rel };
}
const poRules = nameRules.filter((r) => r.id.startsWith("name-po-") && r.id !== "name-po-en");

test("inflected and old names become Dablo in msgstr, the suffix stays", () => {
  const { root, rel } = poFixture(FI_PO);
  applyRules(root, poRules);
  const fi = read(root, rel);
  assert.match(fi, /msgstr "Anna Dabloista palautetta"/);
  assert.match(fi, /msgstr "Uusi Dabloiin"/);
  assert.match(fi, /"Ehdota uusia toimintoja Dabloiin "/);
  assert.match(fi, /msgstr "Dabloot és na Dablo, Dabloutvikler; Antistoat"/);
});

test("inflected names: header, msgid, URLs, e-mail, Stoat.js, stoatchat, placeholders stay", () => {
  const { root, rel } = poFixture(FI_PO);
  applyRules(root, poRules);
  const fi = read(root, rel);
  const before = FI_PO.split("\n");
  const after = fi.split("\n");
  assert.equal(after.length, before.length);
  // header entry
  assert.deepEqual(after.slice(0, 4), before.slice(0, 4));
  // msgid lines and msgid continuation lines: name-po-all renames whole words only
  assert.ok(fi.includes('msgid "Give feedback on Dablo"'));
  assert.ok(fi.includes('"https://github.com/stoatchat/x."\nmsgstr ""'));
  assert.ok(fi.includes('msgid "Revolt and Dablo"'));
  assert.ok(fi.includes('"https://github.com/stoatchat/x Stoat.js stoatchat stoat.chat {stoatName}."'));
});

// The real catalogs: every surviving form is known, and none is left in msgstr.
const WEB = process.env.BRAND_WEB_ROOT;
const skipReal = !WEB && "BRAND_WEB_ROOT is not set (run via scripts/dev/pi-brand.sh test)";

// msgstr entries without the header, as lines, with URL and e-mail tokens dropped.
function msgstrText(po) {
  const out = [];
  for (const m of po.matchAll(/^(msgid[^\n]*(?:\n"[^\n]*)*\n)(msgstr[^\n]*(?:\n"[^\n]*)*)/gm)) {
    if (m[1] === 'msgid ""\n') continue;
    for (const line of m[2].split("\n")) {
      out.push(line.split(/\s+/).filter((t) => !/:\/\/|@/.test(t)).join(" "));
    }
  }
  return out;
}

test("real catalogs: no Stoat or Revolt left in any msgstr", { skip: skipReal }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "name-real-"));
  fs.cpSync(path.join(WEB, CAT), path.join(root, CAT), { recursive: true });
  applyRules(root, nameRules.filter((r) => r.id.startsWith("name-po-")));
  const left = [];
  for (const f of fs.globSync(`${CAT}/*/messages.po`, { cwd: root })) {
    for (const line of msgstrText(read(root, f))) if (/stoat|revolt/i.test(line)) left.push(`${f}: ${line}`);
  }
  assert.deepEqual(left, []);
});

test("real catalogs: name-po-inflected rewrites exactly the known forms", { skip: skipReal }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "name-reach-"));
  fs.cpSync(path.join(WEB, CAT), path.join(root, CAT), { recursive: true });
  const rules = nameRules.filter((r) => r.id.startsWith("name-po-"));
  const inflected = rules.findIndex((r) => r.id === "name-po-inflected");
  applyRules(root, rules.slice(0, inflected));
  const files = fs.globSync(`${CAT}/*/messages.po`, { cwd: root }).sort();
  const before = new Map(files.map((f) => [f, read(root, f)]));
  applyRules(root, [rules[inflected]]);
  const forms = new Set();
  for (const f of files) {
    const a = before.get(f).split("\n");
    const b = read(root, f).split("\n");
    assert.equal(b.length, a.length, f);
    a.forEach((line, i) => {
      if (line === b[i]) return;
      assert.ok(!line.startsWith("msgid"), `${f}:${i + 1}: a msgid line changed`);
      const x = line.split(" ");
      const y = b[i].split(" ");
      x.forEach((t, j) => t !== y[j] && forms.add(t.replace(/^"|[".,;:!?)]+$/g, "")));
    });
  }
  assert.deepEqual([...forms].sort(), [
    "Revolt", "Revoltot",
    "Stoatgrunnlegger", "Stoatia", "Stoatiin", "Stoatille", "Stoatin", "Stoatissa", "Stoatista",
    "Stoattia", "Stoatu", "Stoatutvikler",
    "stoat",
  ]);
});

// The virtual microphone: the branded virtualMic.ts has no imports, so Node runs it.
test("real client: the virtual source is found by its new and its old name", { skip: skipReal }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "name-virtmic-"));
  const files = [
    `${CLIENT}/components/rtc/virtualMic.ts`,
    `${CLIENT}/components/rtc/index.ts`,
    `${CLIENT}/components/app/interface/settings/user/voice/VoiceInputOptions.tsx`,
  ];
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.copyFileSync(path.join(WEB, f), path.join(root, f));
  }
  applyRules(root, nameRules.filter((r) => r.id.startsWith("name-virtual-source")));
  const voice = read(root, files[2]);
  assert.ok(voice.includes('import { isVirtualSource } from "@revolt/rtc";'));
  assert.ok(voice.includes(".filter((dev) => !isVirtualSource(dev.label));"));
  assert.ok(!voice.includes("stoatSinkName"));
  assert.ok(read(root, files[1]).includes('export { isVirtualSource } from "./virtualMic";'));
  const { isVirtualSource, getVirtmic } = await import(pathToFileURL(path.join(root, files[0])).href);
  assert.equal(isVirtualSource("dablo-virtual-source"), true);
  assert.equal(isVirtualSource("Monitor of x:stoat-virtual-source"), true);
  assert.equal(isVirtualSource("dablo-virtual-sink"), false);
  assert.equal(isVirtualSource("Built-in Audio"), false);
  const devices = (labels) => ({ enumerateDevices: async () => labels.map((label, i) => ({ label, deviceId: `d${i}` })) });
  for (const [labels, id] of [
    [["mic", "dablo-virtual-source"], "d1"],
    [["stoat-virtual-source", "mic"], "d0"],
    [["mic"], undefined],
  ]) {
    Object.defineProperty(globalThis, "navigator", { value: { mediaDevices: devices(labels) }, configurable: true });
    assert.equal(await getVirtmic(), id, labels.join(","));
  }
});
