import { appendFileSync, readFileSync, statSync } from "node:fs";
import { review } from "../docs/policy.mjs";
import { comparePlans, comparisonText } from "./diff.mjs";
import { formatReport, exitCodes } from "./report.mjs";

const {
  REVIEW_PLAN_PATH: path,
  REVIEW_BASELINE_PATH: baseline,
  GITHUB_OUTPUT: output,
  GITHUB_STEP_SUMMARY: summary,
} = process.env;

function readPlan(file) {
  if (!file || !statSync(file).isFile()) throw new TypeError();
  return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
}
function single(plan, cap) {
  const result = review(plan);
  const ordered = [...result.findings].sort(
    (a, b) => Number(a.state === "fixed") - Number(b.state === "fixed"),
  );
  const text = formatReport({ ...result, findings: ordered.slice(0, cap) }, "--markdown");
  const tail =
    ordered.length > cap
      ? `\n\nShowing ${cap} of ${ordered.length} findings. Run the CLI locally to see all findings.`
      : "";
  return {
    verdict: result.verdict,
    violations: result.violations,
    covered: result.covered,
    report: text + tail,
    extra: "",
  };
}
function compare(base, plan, cap) {
  const result = comparePlans(base, plan);
  return {
    verdict: result.verdict,
    violations: result.candidate.violations,
    covered: result.candidate.covered,
    report: comparisonText(result, true, cap),
    extra: `new-violations=${result.counts.new}\nfixed=${result.counts.fixed}\nreview-items=${result.counts.review}\n`,
  };
}
try {
  const plan = readPlan(path);
  const result = baseline ? compare(readPlan(baseline), plan, 100) : single(plan, 100);
  appendFileSync(summary, result.report + "\n");
  appendFileSync(
    output,
    `verdict=${result.verdict}\nviolations=${result.violations}\ncovered=${result.covered}\n${result.extra}`,
  );
  console.log(`Azure policy · ${result.verdict}. See the job summary for evaluated controls.`);
  process.exitCode = exitCodes[result.verdict];
} catch {
  if (output) {
    try {
      appendFileSync(output, "verdict=INVALID\n");
    } catch {
      /* Keep paths out of runner logs. */
    }
  }
  console.error("Cannot review the supplied plan inputs or write the GitHub summary.");
  process.exitCode = 1;
}
