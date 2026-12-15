#!/usr/bin/env node
// Node 20+. No cloud credentials, network requests, telemetry or dependencies.
import { readFileSync } from "node:fs";
import { formatReport, exitCodes } from "./report.mjs";
import { review } from "../docs/policy.mjs";

const usage =
  "Usage: terraform show -json review.tfplan | node review/cli.mjs [--json|--markdown]\n       node review/cli.mjs [--json|--markdown] FILE";
const args = process.argv.slice(2);
const flags = args.filter((x) => x.startsWith("--"));
const paths = args.filter((x) => !x.startsWith("--"));

if (args.includes("--help")) console.log(usage);
else if (
  paths.length > 1 ||
  flags.length > 1 ||
  flags.some((x) => !["--json", "--markdown"].includes(x))
) {
  console.error(usage);
  process.exitCode = 1;
} else {
  try {
    const raw = readFileSync(!paths.length || paths[0] === "-" ? 0 : paths[0], "utf8").replace(
      /^\uFEFF/,
      "",
    );
    const result = review(JSON.parse(raw));
    console.log(formatReport(result, flags[0]));
    process.exitCode = exitCodes[result.verdict];
  } catch {
    // SyntaxError messages can contain excerpts of the input, including secrets.
    console.error(
      "Cannot review this input. Supply a readable, non-errored Terraform show -json plan (format 1.x).",
    );
    process.exitCode = 1;
  }
}
