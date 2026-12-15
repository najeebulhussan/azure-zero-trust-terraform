import { appendFileSync, readFileSync, statSync } from "node:fs";
import { review } from "../docs/policy.mjs";
import { formatReport, exitCodes } from "./report.mjs";

const { REVIEW_PLAN_PATH: path, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary } = process.env;
try {
  if (!path || !statSync(path).isFile()) throw new TypeError();
  const result = review(JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")));
  // Bound the job summary for large plans. No raw plan data is included.
  const cap = 100;
  const ordered = [...result.findings].sort(
    (a, b) => Number(a.state === "fixed") - Number(b.state === "fixed"),
  );
  const report = formatReport({ ...result, findings: ordered.slice(0, cap) }, "--markdown");
  const tail =
    ordered.length > cap
      ? `\n\nShowing ${cap} of ${ordered.length} findings. Run the CLI locally to see all findings.`
      : "";
  appendFileSync(summary, report + tail + "\n");
  appendFileSync(
    output,
    `verdict=${result.verdict}\nviolations=${result.violations}\ncovered=${result.covered}\n`,
  );
  console.log(`Azure policy · ${result.verdict}. See the job summary for evaluated controls.`);
  process.exitCode = exitCodes[result.verdict];
} catch {
  if (output) {
    try {
      appendFileSync(output, "verdict=INVALID\n");
    } catch {
      /* Preserve the nonzero exit without disclosing paths. */
    }
  }
  console.error("Cannot review the supplied plan or write the GitHub summary.");
  process.exitCode = 1;
}
