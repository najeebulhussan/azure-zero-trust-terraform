// Generate a synthetic plan excerpt for the command line. No Azure access.
import { cases } from "../docs/cases.mjs";

const choice = process.argv[2] || "block";
if (!["pass", "block", "review"].includes(choice)) {
  console.error("Usage: node review/sample.mjs [pass|block|review]");
  process.exitCode = 1;
} else {
  const plan = structuredClone(cases[choice === "block" ? 0 : 1].plan);
  if (choice === "review") plan.resource_changes[0].change.after_unknown.secure_boot_enabled = true;
  console.log(JSON.stringify(plan));
}
