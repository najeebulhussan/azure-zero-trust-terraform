#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { comparePlans, comparisonText } from "./diff.mjs";
import { demos } from "./examples.mjs";
import { renderReport } from "./html.mjs";
import { exitCodes } from "./report.mjs";

const args = process.argv.slice(2);
const flags = args.filter((x) => x.startsWith("--"));
const paths = args.filter((x) => !x.startsWith("--"));
const demo = flags.includes("--demo");
const formats = flags.filter((x) => x !== "--demo");
const usage =
  "Usage: node review/compare.mjs [--html|--markdown|--json] BASELINE CANDIDATE\n       node review/compare.mjs --demo [--html|--markdown|--json]\nOne input can be - for standard input.";
function load(path) {
  return JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8").replace(/^\uFEFF/, ""));
}
if (args.includes("--help")) console.log(usage);
else if (
  new Set(flags).size !== flags.length ||
  paths.length !== (demo ? 0 : 2) ||
  paths.filter((p) => p === "-").length > 1 ||
  formats.length > 1 ||
  formats.some((f) => !["--json", "--markdown", "--html"].includes(f))
) {
  console.error(usage);
  process.exitCode = 1;
} else {
  try {
    const result = demo ? demos()[0] : comparePlans(load(paths[0]), load(paths[1]));
    const output =
      formats[0] === "--json"
        ? JSON.stringify(result, null, 2)
        : formats[0] === "--html"
          ? renderReport([result], { sample: demo })
          : comparisonText(result, formats[0] === "--markdown");
    console.log(output);
    process.exitCode = exitCodes[result.verdict];
  } catch {
    console.error(
      "Cannot compare these plans. Use readable Terraform 1.x JSON plans with unambiguous resource addresses.",
    );
    process.exitCode = 1;
  }
}
