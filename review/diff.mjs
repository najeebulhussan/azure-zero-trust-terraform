import { inspect, review, supports } from "../docs/policy.mjs";

function requireKey(value) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError("Invalid comparison identity");
  return value;
}

// Addresses and deposed keys exist only in these indexes. Neither index is serialized.
function snapshot(plan) {
  const { covered, skipped, violations, passed, uncertain, findings } = review(plan);
  const index = new Map();
  plan.resource_changes.forEach((r, i) => {
    if (!supports(r)) return;
    const { type, change } = r;
    const keyFor = (address) =>
      JSON.stringify([type, requireKey(address), r.deposed == null ? null : requireKey(r.deposed)]);
    const key = keyFor(r.address);
    const previous = r.previous_address == null ? key : keyFor(r.previous_address);
    if (index.has(key)) throw new TypeError("Duplicate comparison identity");
    const deleted = change.actions.length === 1 && ["delete", "forget"].includes(change.actions[0]);
    const checks = deleted ? [] : inspect(type, change.after, change.after_unknown);
    index.set(key, { key, previous, position: i + 1, type, deleted, checks });
  });
  const gaps = findings.filter((f) => f.id === "PLAN01" || f.id === "PLAN03");
  return { index, gaps, summary: { covered, skipped, violations, passed, uncertain } };
}

function classify(before, after) {
  if (after === "unknown") return "review";
  if (after === "bad") {
    if (before === "bad") return "existing";
    return before === "unknown" ? "unverified" : "new";
  }
  if (before === "bad") return "fixed";
  if (before === "unknown") return "review";
  return null;
}

export function comparePlans(basePlan, candidatePlan) {
  const base = snapshot(basePlan),
    candidate = snapshot(candidatePlan);
  const findings = [],
    consumed = new Set();
  const counts = { new: 0, existing: 0, unverified: 0, fixed: 0, review: 0 };
  let matched = 0,
    moved = 0,
    added = 0,
    removed = 0;
  const record = (state, entry) => {
    findings.push({ state, ...entry });
    counts[state]++;
  };
  for (const [side, plan] of [
    ["Baseline", base],
    ["Candidate", candidate],
  ]) {
    for (const gap of plan.gaps) record("review", { id: gap.id, fix: side + " — " + gap.fix });
  }
  for (const item of candidate.index.values()) {
    const current = base.index.get(item.key);
    const prior = base.index.get(item.previous);
    if (current && prior && current !== prior) throw new TypeError("Ambiguous move");
    const old = current || prior;
    if (old && consumed.has(old.key)) throw new TypeError("Duplicate move");
    if (old) consumed.add(old.key);
    const origin = old && !old.deleted ? old : null;
    const renamed = !!origin && origin.key !== item.key;
    const row = {
      position: item.position,
      baselinePosition: origin?.position ?? null,
      type: item.type,
      moved: renamed,
    };
    if (item.deleted) {
      removed++;
      record("review", {
        ...row,
        id: "PLAN02",
        fix: "Review the resource removal and check its dependencies.",
      });
      continue;
    }
    if (origin) {
      matched++;
      if (renamed) moved++;
    } else added++;
    for (const { id, field, fix, state: after } of item.checks) {
      const before = origin?.checks.find((x) => x.id === id)?.state ?? "absent";
      const state = classify(before, after);
      if (!state) continue;
      const note =
        after === "unknown"
          ? "Resolve the candidate value before approving this change."
          : before === "unknown" && after === "ok"
            ? "The candidate passes, but the baseline value was unknown. Verify the baseline."
            : state === "fixed"
              ? "The candidate now meets this control."
              : fix;
      record(state, { ...row, id, field, before, after, fix: note });
    }
  }
  for (const old of base.index.values()) {
    if (old.deleted || consumed.has(old.key)) continue;
    removed++;
    record("review", {
      id: "CMP01",
      type: old.type,
      position: null,
      baselinePosition: old.position,
      fix: "This baseline resource is missing from the candidate. Check the workspace and plan scope.",
    });
  }
  // A missing resource or indeterminate value can never earn credit for a fix.
  const violations = counts.new + counts.existing + counts.unverified;
  if (violations !== candidate.summary.violations) throw new Error("Inconsistent policy counts");
  const order = { new: 0, unverified: 1, existing: 2, review: 3, fixed: 4 };
  findings.sort((a, b) => order[a.state] - order[b.state]);
  return {
    schema: 1,
    verdict: violations ? "BLOCK" : counts.review ? "REVIEW" : "PASS",
    baseline: base.summary,
    candidate: candidate.summary,
    counts,
    matched,
    moved,
    added,
    removed,
    findings,
  };
}

export function comparisonText(report, markdown = false, limit = Infinity) {
  const { baseline, candidate, counts, verdict, findings } = report;
  const lines = [
    (markdown ? "## " : "") + "Azure plan comparison · " + verdict,
    "",
    `Violations ${baseline.violations} → ${candidate.violations} · ${counts.new} new · ${counts.existing} existing · ${counts.unverified} unverified · ${counts.fixed} fixed · ${counts.review} for review`,
    `Resources evaluated ${baseline.covered} → ${candidate.covered} · Skipped ${baseline.skipped} → ${candidate.skipped} · ${report.moved} moved`,
    "",
  ];
  for (const f of findings.slice(0, limit)) {
    const ref = f.type
      ? `${f.type} · baseline ${f.baselinePosition ? "#" + f.baselinePosition : "—"} → candidate ${f.position ? "#" + f.position : "—"} · `
      : "";
    lines.push(`- [${f.state}] ${ref}${f.id} ${f.field ?? ""} — ${f.fix}`);
  }
  if (findings.length > limit) lines.push("", "Showing " + limit + " of " + findings.length + " items.");
  lines.push("", "Positions are one-based in each plan. Check skipped resources and scope separately.");
  return lines.join("\n");
}
