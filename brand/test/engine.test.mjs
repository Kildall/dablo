import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  substitute,
  rename,
  writeFile,
  applyRules,
  RuleError,
} from "../engine.mjs";

function tmpWeb(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "brand-"));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), body);
  }
  return root;
}
const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("substitute replaces the single occurrence", () => {
  const root = tmpWeb({ "a.txt": "hello Stoat world" });
  const { applied } = applyRules(root, [
    substitute({ id: "s1", file: "a.txt", find: "Stoat", replace: "Dablo" }),
  ]);
  assert.equal(read(root, "a.txt"), "hello Dablo world");
  assert.deepEqual(applied, ["s1"]);
});

test("substitute throws naming the id on 0 matches", () => {
  const root = tmpWeb({ "a.txt": "nothing" });
  assert.throws(
    () => applyRules(root, [substitute({ id: "zero-id", file: "a.txt", find: "X", replace: "Y" })]),
    (e) => e instanceof RuleError && e.message.includes("zero-id"),
  );
});

test("substitute throws naming the id on 2 matches with count 1", () => {
  const root = tmpWeb({ "a.txt": "X and X" });
  assert.throws(
    () => applyRules(root, [substitute({ id: "two-id", file: "a.txt", find: "X", replace: "Y" })]),
    (e) => e instanceof RuleError && e.message.includes("two-id"),
  );
});

test("substitute count 2 accepts exactly 2", () => {
  const root = tmpWeb({ "a.txt": "X and X", "b.txt": "X X X" });
  applyRules(root, [substitute({ id: "c2", file: "a.txt", find: "X", replace: "Y", count: 2 })]);
  assert.equal(read(root, "a.txt"), "Y and Y");
  assert.throws(() =>
    applyRules(root, [substitute({ id: "c2b", file: "b.txt", find: "X", replace: "Y", count: 2 })]),
  );
});

test("substitute throws naming the id when find equals replace", () => {
  assert.throws(
    () => substitute({ id: "noop-id", file: "a.txt", find: "same", replace: "same" }),
    (e) => e instanceof RuleError && e.message.includes("noop-id"),
  );
});

test("substitute treats find literally and replace without $ patterns", () => {
  const root = tmpWeb({ "a.txt": "a.b $& c" });
  applyRules(root, [substitute({ id: "lit", file: "a.txt", find: "a.b", replace: "$&$&" })]);
  assert.equal(read(root, "a.txt"), "$&$& $& c");
});

test("rename replaces over globbed files and throws below minFiles", () => {
  const root = tmpWeb({ "d/a.txt": "Stoat", "d/b.txt": "Stoat Stoat", "d/c.txt": "none" });
  applyRules(root, [rename({ id: "r1", globs: ["d/*.txt"], pattern: /Stoat/g, replace: "Dablo", minFiles: 2 })]);
  assert.equal(read(root, "d/a.txt"), "Dablo");
  assert.equal(read(root, "d/b.txt"), "Dablo Dablo");
  assert.equal(read(root, "d/c.txt"), "none");
  assert.throws(
    () => applyRules(root, [rename({ id: "r-min", globs: ["d/*.txt"], pattern: /Stoat/g, replace: "X", minFiles: 1 })]),
    (e) => e instanceof RuleError && e.message.includes("r-min"),
  );
});

test("check mode leaves files byte-identical but still validates", () => {
  const root = tmpWeb({ "a.txt": "Stoat", "src/x.txt": "keep" });
  const rules = [
    substitute({ id: "s", file: "a.txt", find: "Stoat", replace: "Dablo" }),
    rename({ id: "r", globs: ["a.txt"], pattern: /Dablo/g, replace: "D" }),
    writeFile({ id: "w", file: "src/new.txt", from: "test/engine.test.mjs" }),
  ];
  const { applied } = applyRules(root, rules, { check: true });
  assert.deepEqual(applied, ["s", "r", "w"]);
  assert.equal(read(root, "a.txt"), "Stoat");
  assert.equal(fs.existsSync(path.join(root, "src/new.txt")), false);
  assert.throws(() =>
    applyRules(root, [substitute({ id: "bad", file: "a.txt", find: "nope", replace: "x" })], { check: true }),
  );
});

test("rules apply in order, later rule sees earlier output", () => {
  const root = tmpWeb({ "a.txt": "one" });
  applyRules(root, [
    substitute({ id: "1", file: "a.txt", find: "one", replace: "two" }),
    substitute({ id: "2", file: "a.txt", find: "two", replace: "three" }),
  ]);
  assert.equal(read(root, "a.txt"), "three");
});

test("check mode also sees earlier rule output (in memory)", () => {
  const root = tmpWeb({ "a.txt": "one" });
  applyRules(
    root,
    [
      substitute({ id: "1", file: "a.txt", find: "one", replace: "two" }),
      substitute({ id: "2", file: "a.txt", find: "two", replace: "three" }),
    ],
    { check: true },
  );
  assert.equal(read(root, "a.txt"), "one");
});

test("writeFile refuses to overwrite without overwrite: true", () => {
  const brandDir = tmpWeb({ "src.txt": "new" });
  const root = tmpWeb({ "dir/f.txt": "old" });
  const base = { id: "w", file: "dir/f.txt", from: path.join(brandDir, "src.txt") };
  assert.throws(
    () => applyRules(root, [writeFile(base)]),
    (e) => e instanceof RuleError && e.message.includes("w"),
  );
  assert.equal(read(root, "dir/f.txt"), "old");
  applyRules(root, [writeFile({ ...base, overwrite: true })]);
  assert.equal(read(root, "dir/f.txt"), "new");
});

test("writeFile creates a new file but throws when the parent dir is missing", () => {
  const brandDir = tmpWeb({ "src.txt": "new" });
  const root = tmpWeb({ "dir/f.txt": "old" });
  const from = path.join(brandDir, "src.txt");
  applyRules(root, [writeFile({ id: "ok", file: "dir/g.txt", from })]);
  assert.equal(read(root, "dir/g.txt"), "new");
  assert.throws(() => applyRules(root, [writeFile({ id: "nodir", file: "missing/g.txt", from })]));
});
