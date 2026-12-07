// Task 2: the displayed word "Stoat" becomes "Dablo". Case-sensitive, whole word.
// Left alone: identifiers (createStoatWebVariables), lowercase stoat.js / stoatchat,
// "Stoat.js", URLs (any whitespace-delimited token containing http(s)://) and
// import/export specifiers. Links and Stoat-only texts are Task 3.
import { rename, substitute } from "../engine.mjs";

const CLIENT = "packages/client";
const WORD = /\bStoat\b(?!\.js)/g;
const URL_TOKEN = /https?:\/\//;
const MODULE_SPECIFIER = /^\s*(?:import|export)\b.*\bfrom\s+["']|^\s*import\s+["']|\bimport\(\s*["']/;

// Rename inside one line, skipping URL tokens.
function renameLine(line) {
  return line.replace(/\S+/g, (tok) => (URL_TOKEN.test(tok) ? tok : tok.replace(WORD, "Dablo")));
}

const sourceLine = (line) => (MODULE_SPECIFIER.test(line) ? line : renameLine(line));
// .po: msgid/msgstr and their continuation lines only; "#" comment lines are left as is.
const poLine = (line) => (line.startsWith("#") ? line : renameLine(line));

const LINE = /^[^\n]+$/gm;

// Translations inflect the name or keep the old one: Finnish "Stoatista", Czech
// "Stoatu" and "na stoat", Norwegian "Stoatutvikler", Hungarian "Revoltot",
// Thai "Revolt". In msgstr entries only (msgid must follow the source), the stem
// becomes "Dablo" and the suffix stays. Left alone: the header entry (msgid ""
// directly followed by msgstr), URL and e-mail tokens, a stem inside a word,
// after "/", ".", "@", "+", "_", "{" or "$" (placeholders), or followed by ".js" or "chat", and any token
// that looks like a host or file name (a "." followed by a letter).
const MSGSTR_ENTRY = /^(msgid[^\n]*(?:\n"[^\n]*)*\n)(msgstr[^\n]*(?:\n"[^\n]*)*)/gm;
const NAME_STEM =
  /(?<![\p{sc=Latin}\p{sc=Greek}\p{sc=Cyrillic}\p{N}_\/.@+{$])(?:[Ss]toat|Revolt)(?!chat)(?![\p{L}\p{N}_-]*\.\p{L})/gu;
const SKIP_TOKEN = /:\/\/|@/;
const inflectedLine = (line) =>
  line.replace(/\S+/g, (tok) => (SKIP_TOKEN.test(tok) ? tok : tok.replace(NAME_STEM, "Dablo")));
const inflectedEntry = (_, msgid, msgstr) =>
  msgid === 'msgid ""\n' ? msgid + msgstr : msgid + msgstr.split("\n").map(inflectedLine).join("\n");
const srcGlobs = ["src", "components"].flatMap((d) => [`${CLIENT}/${d}/**/*.ts`, `${CLIENT}/${d}/**/*.tsx`]);

// The Linux desktop's virtual microphone (screen-share audio) is now
// dablo-virtual-source (desktop/src/constants.ts). Builds from before the rename
// still create stoat-virtual-source, so the client accepts both names.
const VIRTUAL_MIC = `${CLIENT}/components/rtc/virtualMic.ts`;
const VOICE_INPUT = `${CLIENT}/components/app/interface/settings/user/voice/VoiceInputOptions.tsx`;
const virtualSource = [
  substitute({
    id: "name-virtual-source-match",
    file: VIRTUAL_MIC,
    find: 'export const stoatSinkName = "stoat-virtual-source";\n',
    replace: `export const stoatSinkName = "stoat-virtual-source";

/** Dablo: the desktop's virtual source, by its new or its old name. */
export function isVirtualSource(label: string) {
  const name = label.split(":").pop();
  return name === "dablo-virtual-source" || name === stoatSinkName;
}
`,
  }),
  substitute({
    id: "name-virtual-source-find",
    file: VIRTUAL_MIC,
    find: `    const audioDevice = devices.find(
      ({ label }) => label.split(":").pop() === stoatSinkName,
    );
`,
    replace: "    const audioDevice = devices.find(({ label }) => isVirtualSource(label));\n",
  }),
  substitute({
    id: "name-virtual-source-export",
    file: `${CLIENT}/components/rtc/index.ts`,
    find: 'export { stoatSinkName } from "./virtualMic";\n',
    replace: 'export { isVirtualSource } from "./virtualMic";\n',
  }),
  substitute({
    id: "name-virtual-source-import",
    file: VOICE_INPUT,
    find: 'import { stoatSinkName } from "@revolt/rtc";\n',
    replace: 'import { isVirtualSource } from "@revolt/rtc";\n',
  }),
  substitute({
    id: "name-virtual-source-filter",
    file: VOICE_INPUT,
    find: '      .filter((dev) => dev.label.split(":").pop() !== stoatSinkName);\n',
    replace: "      .filter((dev) => !isVirtualSource(dev.label));\n",
  }),
];

export default [
  // English catalog must exist and change: it carries the source strings.
  rename({
    id: "name-po-en",
    globs: [`${CLIENT}/components/i18n/catalogs/en/messages.po`],
    pattern: LINE,
    replace: poLine,
  }),
  // Every other locale: msgid must follow the source, msgstr carries the word too.
  rename({
    id: "name-po-all",
    globs: [`${CLIENT}/components/i18n/catalogs/*/messages.po`],
    pattern: LINE,
    replace: poLine,
    minFiles: 0,
  }),
  // After name-po-all: what is left is the name with a suffix, in lower case, or
  // Revolt. brand/test/name.test.mjs pins the forms it rewrites in the real catalogs.
  rename({
    id: "name-po-inflected",
    globs: [`${CLIENT}/components/i18n/catalogs/*/messages.po`],
    pattern: MSGSTR_ENTRY,
    replace: inflectedEntry,
    minFiles: 0,
  }),
  rename({
    id: "name-source",
    globs: srcGlobs,
    pattern: LINE,
    replace: sourceLine,
  }),
  substitute({
    id: "name-title",
    file: `${CLIENT}/index.html`,
    find: "<title>Stoat</title>",
    replace: "<title>Dablo</title>",
  }),
  // short_name first: afterwards `name: "Stoat"` matches exactly once.
  substitute({
    id: "name-manifest-short",
    file: `${CLIENT}/vite.config.ts`,
    find: 'short_name: "Stoat"',
    replace: 'short_name: "Dablo"',
  }),
  substitute({
    id: "name-manifest-name",
    file: `${CLIENT}/vite.config.ts`,
    find: 'name: "Stoat"',
    replace: 'name: "Dablo"',
  }),
  ...virtualSource,
];
