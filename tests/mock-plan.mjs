// Ensure the CLI actually accepts the AzureRM defaults, using Terraform's
// in-memory mock plan. No JSON plan or test log is persisted as an artifact.
import { createInterface } from "node:readline";
import { review } from "../docs/policy.mjs";
import assert from "node:assert/strict";
let seen = false;
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const event = JSON.parse(line);
  if (event.type !== "test_plan" || event["@testrun"] !== "private_by_default") continue;
  const result = review({ format_version: "1.0", resource_changes: event.test_plan.resource_changes });
  console.log("Default mock plan", result);
  assert.equal(result.covered, 9); // 3 NSGs, 3 subnets, ACR, Key Vault, Linux VM
  assert.equal(result.verdict, "PASS");
  seen = true;
}
assert.ok(seen, "No private_by_default plan found in terraform test -verbose -json output.");
