import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { cases } from "../docs/cases.mjs";

for (const [verdict, code] of [
  ["BLOCK", 2],
  ["PASS", 0],
  ["REVIEW", 3],
  ["INVALID", 1],
]) {
  test("action returns " + verdict + " without echoing plan fields", (t) => {
    const root = mkdtempSync(join(tmpdir(), "azure review "));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const path = join(root, "plan SENTINEL.json"),
      out = join(root, "out"),
      summary = join(root, "summary");
    const plan = structuredClone(cases[code === 2 ? 0 : 1].plan);
    plan.resource_changes[0].address = "SENTINEL";
    if (code === 3) plan.complete = false;
    writeFileSync(path, code === 1 ? "SENTINEL" : JSON.stringify(plan));
    const job = spawnSync(process.execPath, ["review/action.mjs"], {
      encoding: "utf8",
      env: {
        ...process.env,
        REVIEW_PLAN_PATH: path,
        GITHUB_OUTPUT: out,
        GITHUB_STEP_SUMMARY: summary,
      },
    });
    assert.equal(job.status, code);
    const outputs = readFileSync(out, "utf8");
    const md = existsSync(summary) ? readFileSync(summary, "utf8") : "";
    assert.match(outputs, new RegExp("verdict=" + verdict + "\\n"));
    if (code !== 1) assert.match(md, /^## Azure policy/);
    assert.doesNotMatch(outputs + md + job.stdout + job.stderr, /SENTINEL/);
  });
}
