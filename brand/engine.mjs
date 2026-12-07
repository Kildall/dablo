// Dablo brand layer engine. Edits a COPY of web/ at build time; web/ itself stays
// pristine upstream. Built-ins only. See brand/README.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BRAND_DIR = path.dirname(fileURLToPath(import.meta.url));

export class RuleError extends Error {
  constructor(id, message) {
    super(`[${id}] ${message}`);
    this.name = "RuleError";
    this.ruleId = id;
  }
}

export function substitute({ id, file, find, replace, count = 1 }) {
  // a rule that changes nothing would pass silently forever
  if (find === replace) throw new RuleError(id, `find equals replace (a no-op rule) in ${file}`);
  return { kind: "substitute", id, file, find, replace, count };
}

export function rename({ id, globs, pattern, replace, minFiles = 1 }) {
  return { kind: "rename", id, globs, pattern, replace, minFiles };
}

export function writeFile({ id, file, from, overwrite = false }) {
  return { kind: "writeFile", id, file, from, overwrite };
}

// A view of the web tree. Writes go to `pending`; in apply mode they are flushed
// to disk after every rule, in check mode they stay in memory so later rules
// still see earlier output while the disk is never touched.
class Tree {
  constructor(root, check) {
    this.root = root;
    this.check = check;
    this.pending = new Map(); // relative path -> content (string | Buffer)
  }
  abs(rel) {
    return path.join(this.root, rel);
  }
  exists(rel) {
    return this.pending.has(rel) || fs.existsSync(this.abs(rel));
  }
  read(rel) {
    if (this.pending.has(rel)) return this.pending.get(rel).toString();
    return fs.readFileSync(this.abs(rel), "utf8");
  }
  write(rel, content) {
    if (this.check) this.pending.set(rel, content);
    else fs.writeFileSync(this.abs(rel), content);
  }
  list(globs) {
    const found = new Set();
    for (const g of globs) {
      for (const f of fs.globSync(g, { cwd: this.root })) {
        if (fs.statSync(this.abs(f)).isFile()) found.add(f);
      }
      for (const f of this.pending.keys()) if (path.matchesGlob(f, g)) found.add(f);
    }
    return [...found].sort();
  }
}

function countOccurrences(text, needle) {
  if (needle === "") return 0;
  let n = 0;
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) n++;
  return n;
}

const handlers = {
  substitute(rule, tree) {
    const { id, file, find, replace, count } = rule;
    if (!tree.exists(file)) throw new RuleError(id, `file not found: ${file}`);
    const text = tree.read(file);
    const found = countOccurrences(text, find);
    if (found !== count) {
      throw new RuleError(id, `expected ${count} occurrence(s) of ${JSON.stringify(find)} in ${file}, found ${found}`);
    }
    // split/join: literal replacement, no `$&` style patterns
    tree.write(file, text.split(find).join(replace));
  },

  rename(rule, tree) {
    const { id, globs, pattern, replace, minFiles } = rule;
    const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
    const re = new RegExp(pattern.source, flags);
    let changed = 0;
    for (const file of tree.list(globs)) {
      const text = tree.read(file);
      const next = text.replace(re, replace);
      if (next !== text) {
        tree.write(file, next);
        changed++;
      }
    }
    if (changed < minFiles) {
      throw new RuleError(id, `changed ${changed} file(s), expected at least ${minFiles} for ${globs.join(", ")}`);
    }
  },

  writeFile(rule, tree, brandDir) {
    const { id, file, from, overwrite } = rule;
    const src = path.resolve(brandDir, from);
    if (!fs.existsSync(src)) throw new RuleError(id, `source not found: ${from}`);
    const parent = path.dirname(file);
    if (parent !== "." && !tree.exists(parent) && !tree.list([`${parent}/*`]).length) {
      throw new RuleError(id, `destination directory does not exist: ${parent}`);
    }
    if (tree.exists(file) && !overwrite) {
      throw new RuleError(id, `${file} exists; pass overwrite: true to replace it`);
    }
    tree.write(file, fs.readFileSync(src));
  },
};

export function applyRules(webRoot, rules, { check = false, brandDir = BRAND_DIR } = {}) {
  const tree = new Tree(webRoot, check);
  const applied = [];
  for (const rule of rules) {
    const handler = handlers[rule.kind];
    if (!handler) throw new RuleError(rule.id ?? "?", `unknown rule kind: ${rule.kind}`);
    handler(rule, tree, brandDir);
    applied.push(rule.id);
  }
  return { applied };
}
