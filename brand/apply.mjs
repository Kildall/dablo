// node brand/apply.mjs <webRoot> [--check]
// Applies the ordered rule list to a copy of web/. Exit 1 on any failed rule.
import path from "node:path";
import { applyRules, RuleError } from "./engine.mjs";
import rules from "./rules/index.mjs";

const args = process.argv.slice(2);
const check = args.includes("--check");
const [webRoot] = args.filter((a) => !a.startsWith("--"));
if (!webRoot) {
  console.error("usage: node brand/apply.mjs <webRoot> [--check]");
  process.exit(2);
}

// Rules depend on earlier output, so the first failing rule stops the run.
const root = path.resolve(webRoot);
try {
  const { applied } = applyRules(root, rules, { check });
  console.log(`${check ? "checked" : "applied"} ${applied.length} rule(s)`);
} catch (e) {
  if (!(e instanceof RuleError)) throw e;
  console.error(e.message);
  process.exit(1);
}
