import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

test("Stoat becomes Dablo in .po msgid and msgstr, all locales", () => {
  const root = fixture();
  applyRules(root, nameRules);
  const en = read(root, `${CAT}/en/messages.po`);
  assert.match(en, /msgid "Dablo works best as an app"\nmsgstr "Dablo works best as an app"/);
  assert.match(en, /"Join Dablo today, "\n"it is free"/);
  assert.match(read(root, `${CAT}/de/messages.po`), /msgid "Discover Dablo"\nmsgstr "Entdecke Dablo"/);
  assert.ok(!/Stoat works|Join Stoat/.test(en));
});

test(".po without the word does not throw and is unchanged", () => {
  const root = fixture();
  applyRules(root, nameRules);
  assert.equal(read(root, `${CAT}/fr/messages.po`), FR_PO);
});

test(".po keeps msgid/msgstr pairing and comment lines", () => {
  const root = fixture();
  applyRules(root, nameRules);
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
  applyRules(root, nameRules);
  const tsx = read(root, `${CLIENT}/src/A.tsx`);
  assert.match(tsx, /<Trans>Dablo rocks!<\/Trans>/);
  assert.match(tsx, /t`Dablo will start in the system tray\.`/);
  assert.match(tsx, /otpauth:\/\/totp\/Dablo:\$\{id\}\?secret=1&issuer=Dablo/);
  assert.equal(read(root, `${CLIENT}/components/b/B.ts`), 'export const n = "Dablo";\n');
});

test("identifiers, imports, URLs and stoat.js stay byte-identical", () => {
  const root = fixture();
  applyRules(root, nameRules);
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
  applyRules(root, nameRules);
  assert.match(read(root, `${CLIENT}/index.html`), /<title>Dablo<\/title>/);
  const v = read(root, `${CLIENT}/vite.config.ts`);
  assert.match(v, /name: "Dablo",\n\s+short_name: "Dablo",/);
  assert.ok(v.includes('"@stoat/lib"'));
});
