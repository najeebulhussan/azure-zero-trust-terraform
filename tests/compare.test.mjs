import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { comparePlans, comparisonText } from "../review/diff.mjs";
import { demos, examplePlans } from "../review/examples.mjs";
import { renderReport } from "../review/html.mjs";

function tmp(t) {
  const root = mkdtempSync(join(tmpdir(), "compare private "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return (name, plan) => {
    const p = join(root, name);
    if (plan) writeFileSync(p, JSON.stringify(plan));
    return p;
  };
}
const run = (args, input) =>
  spawnSync(process.execPath, ["review/compare.mjs", ...args], { encoding: "utf8", input });
test("flat totals do not conceal new failures or erase existing failures", () => {
  const [r] = demos();
  assert.equal(r.verdict, "BLOCK");
  assert.equal(r.baseline.violations, 3);
  assert.equal(r.candidate.violations, 3);
  assert.deepEqual(r.counts, { new: 2, existing: 1, unverified: 0, fixed: 2, review: 0 });
  assert.equal(r.matched, 5);
  assert.equal(r.moved, 1);
  const subnet = r.findings.find((x) => x.id === "NET01");
  assert.equal(subnet.position, 1);
  assert.equal(subnet.baselinePosition, 4);
  assert.equal(subnet.moved, true);
  assert.equal(subnet.state, "existing");
});
test("uses the two planned states, never the Terraform before values or array order", () => {
  const { baseline } = examplePlans();
  const same = structuredClone(baseline);
  same.resource_changes.reverse();
  for (const resource of same.resource_changes) resource.change.before = {};
  const r = comparePlans(baseline, same);
  assert.equal(r.counts.existing, 3);
  assert.equal(r.counts.new, 0);
  assert.equal(r.counts.fixed, 0);
  assert.equal(r.verdict, "BLOCK");
});
test("adding a different resource of the same type cannot fix an omitted one", () => {
  const { baseline, clean } = examplePlans();
  clean.resource_changes[4].address += "other";
  const r = comparePlans(baseline, clean);
  assert.equal(r.verdict, "REVIEW");
  assert.equal(r.added, 1);
  assert.equal(r.removed, 1);
  assert.equal(r.counts.fixed, 2);
  assert.equal(r.findings[0].id, "CMP01");
});
test("deletion and forget are held, never reported as fixed", () => {
  for (const op of ["delete", "forget"]) {
    const { baseline, clean } = examplePlans();
    clean.resource_changes[4].change = { actions: [op], after: null };
    const r = comparePlans(baseline, clean);
    assert.equal(r.verdict, "REVIEW");
    assert.equal(r.counts.fixed, 2);
    assert.equal(r.removed, 1);
    assert.deepEqual(
      r.findings.filter((f) => f.state === "review").map((f) => f.id),
      ["PLAN02"],
    );
  }
});
test("unknown target, unknown baseline and unsupported-only plans cannot pass", () => {
  const { baseline, pending, clean } = examplePlans();
  const r = comparePlans(baseline, pending);
  assert.equal(r.counts.fixed, 1);
  assert.equal(r.counts.review, 2);
  baseline.resource_changes[0].change.after_unknown = { admin_enabled: true };
  assert.equal(comparePlans(baseline, clean).verdict, "REVIEW");
  clean.resource_changes[1].change.after.admin_enabled = true;
  const failed = comparePlans(baseline, clean);
  assert.equal(failed.verdict, "BLOCK");
  assert.equal(failed.counts.unverified, 1);
  assert.equal(failed.counts.new, 0);
  const empty = { ...baseline, resource_changes: [] };
  assert.equal(comparePlans(empty, empty).verdict, "REVIEW");
});
test("deposed objects are separate from current objects, even at the same address", () => {
  const { baseline, clean } = examplePlans();
  const deposed = structuredClone(baseline.resource_changes[0]);
  deposed.deposed = "private-deposed-identifier";
  deposed.change = { actions: ["delete"], after: null };
  clean.resource_changes.push(deposed);
  const r = comparePlans(baseline, clean);
  assert.equal(r.verdict, "REVIEW");
  assert.equal(r.matched, 5);
  assert.doesNotMatch(JSON.stringify(r), /private-deposed-identifier/);
});
test("ambiguous, duplicate, or missing identities are invalid", () => {
  for (const name of ["duplicate", "missing", "move"]) {
    const { baseline, clean } = examplePlans();
    const target = clean.resource_changes[1];
    if (name === "duplicate") clean.resource_changes.push(target);
    if (name === "missing") delete target.address;
    if (name === "move")
      clean.resource_changes.push({
        ...target,
        address: target.address + ".another",
        previous_address: target.address,
      });
    assert.throws(() => comparePlans(baseline, clean));
  }
});
test("incomplete and deferred plans hold an otherwise passing decision", () => {
  const { baseline, clean } = examplePlans();
  for (const plan of [
    { ...baseline, complete: false },
    { ...baseline, deferred_changes: [{}] },
  ]) {
    assert.equal(comparePlans(plan, clean).verdict, "REVIEW");
  }
  assert.equal(comparePlans(baseline, clean).verdict, "PASS");
});
test("report outputs omit raw inputs and have integrity-checked inline assets", () => {
  const { baseline, mixed } = examplePlans();
  const malicious = "SENTINEL</script><script>alert(1)</script>";
  for (const p of [baseline, mixed]) {
    p.variables = { unsafe: { value: malicious } };
    for (const r of p.resource_changes) {
      r.address += malicious;
      if (r.previous_address) r.previous_address += malicious;
      r.change.after.unrelated = malicious;
      r.change.before = { secret: malicious };
      r.change.after_sensitive = { unrelated: true };
    }
  }
  const report = comparePlans(baseline, mixed),
    html = renderReport([report]);
  for (const value of [html, comparisonText(report, true), JSON.stringify(report)]) {
    assert.doesNotMatch(value, /SENTINEL|module\.demo/);
  }
  for (const tag of ["script", "style"]) {
    const content = html.match(new RegExp("<" + tag + ">([\\s\\S]+?)</" + tag + ">"))[1];
    const digest = createHash("sha256").update(content).digest("base64");
    assert.ok(html.includes("'sha256-" + digest + "'"));
  }
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<(?:link|script|img|iframe|a) [^>]*(?:src|href)=/);
});
test("CLI handles standard input, private paths, HTML and all exit codes", (t) => {
  const file = tmp(t);
  const { baseline, mixed, clean, pending } = examplePlans();
  const old = file("SENTINEL base.json", baseline);
  for (const [candidate, code] of [
    [mixed, 2],
    [clean, 0],
    [pending, 3],
  ]) {
    const job = run(["--json", old, "-"], JSON.stringify(candidate));
    assert.equal(job.status, code);
    assert.deepEqual(JSON.parse(job.stdout), comparePlans(baseline, candidate));
    const page = run(["--html", old, file("SENTINEL candidate.json", candidate)]);
    assert.equal(page.status, code);
    assert.match(page.stdout, /Offline report/);
    assert.doesNotMatch(page.stdout + page.stderr, /SENTINEL/);
  }
  for (const args of [
    [old, "-"],
    ["-", "-"],
    ["--json", "--html", old, "-"],
    ["--demo", "SENTINEL"],
  ]) {
    const invalid = run(args, '{"value":SENTINEL}');
    assert.equal(invalid.status, 1);
    assert.doesNotMatch(invalid.stdout + invalid.stderr, /SENTINEL/);
  }
});
test("GitHub comparison summary and outputs preserve blocking and review decisions", (t) => {
  const file = tmp(t),
    plans = examplePlans();
  for (const [kind, code] of [
    ["mixed", 2],
    ["pending", 3],
    ["clean", 0],
  ]) {
    const out = file(kind + "out"),
      md = file(kind + "summary");
    const job = spawnSync(process.execPath, ["review/action.mjs"], {
      encoding: "utf8",
      env: {
        ...process.env,
        GITHUB_OUTPUT: out,
        GITHUB_STEP_SUMMARY: md,
        REVIEW_BASELINE_PATH: file("SENTINEL baseline", plans.baseline),
        REVIEW_PLAN_PATH: file("SENTINEL candidate", plans[kind]),
      },
    });
    assert.equal(job.status, code);
    const o = readFileSync(out, "utf8"),
      s = readFileSync(md, "utf8");
    assert.match(s, /Azure plan comparison/);
    assert.doesNotMatch(o + s + job.stderr + job.stdout, /SENTINEL|module\.demo/);
    assert.ok(o.includes("new-violations=" + (kind === "mixed" ? 2 : 0)));
    assert.ok(o.includes("review-items=" + (kind === "pending" ? 2 : 0)));
    assert.ok(o.includes("fixed=" + { mixed: 2, pending: 1, clean: 3 }[kind]));
  }
});
