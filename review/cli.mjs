#!/usr/bin/env node
// Node 20+. No cloud credentials, network requests, telemetry or dependencies.
import { readFileSync } from "node:fs";
import { review } from "../docs/policy.mjs";

const usage = "Usage: terraform show -json review.tfplan | node review/cli.mjs [--json|--markdown]\n       node review/cli.mjs [--json|--markdown] FILE";
const args = process.argv.slice(2);
const flags = args.filter(x => x.startsWith("--"));
const paths = args.filter(x => !x.startsWith("--"));

function print(result, format) {
  if (format === "--json") return console.log(JSON.stringify(result,null,2));
  const md = format === "--markdown";
  const lines = [
    (md ? "## " : "") + "Azure policy · " + result.verdict,
    "",
    `${result.covered} evaluated · ${result.skipped} skipped · ${result.passed} passing controls · ${result.violations} violation${result.violations === 1 ? "" : "s"} · ${result.uncertain} for review`,
    ""
  ];
  for (const f of result.findings) {
    const resource = f.position ? `change #${f.position} · ${f.type} · ` : "";
    const detail = f.state === "fixed" ? "Now meets the policy." : f.fix;
    lines.push(`- ${resource}${f.id} [${f.state}] ${f.field || ""} ${detail}`.trimEnd());
  }
  lines.push("", "Only the listed Azure controls were evaluated. Review other changes separately.");
  console.log(lines.join("\n"));
}

if (args.includes("--help")) console.log(usage);
else if (paths.length > 1 || flags.length > 1 || flags.some(x => !["--json","--markdown"].includes(x))) {
  console.error(usage);
  process.exitCode = 1;
} else {
  try {
    const raw = readFileSync(!paths.length || paths[0] === "-" ? 0 : paths[0], "utf8").replace(/^\uFEFF/, "");
    const result = review(JSON.parse(raw));
    print(result, flags[0]);
    process.exitCode = {PASS:0,BLOCK:2,REVIEW:3}[result.verdict];
  } catch {
    // SyntaxError messages can contain excerpts of the input, including secrets.
    console.error("Cannot review this input. Supply a readable, non-errored Terraform show -json plan (format 1.x).");
    process.exitCode = 1;
  }
}
