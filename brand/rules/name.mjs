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
const srcGlobs = ["src", "components"].flatMap((d) => [`${CLIENT}/${d}/**/*.ts`, `${CLIENT}/${d}/**/*.tsx`]);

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
];
