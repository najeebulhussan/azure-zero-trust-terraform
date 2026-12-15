export const exitCodes = { PASS: 0, BLOCK: 2, REVIEW: 3 };

export function formatReport(result, format) {
  if (format === "--json") return JSON.stringify(result, null, 2);
  const md = format === "--markdown";
  const lines = [
    (md ? "## " : "") + "Azure policy · " + result.verdict,
    "",
    `${result.covered} evaluated · ${result.skipped} skipped · ${result.passed} passing controls · ${result.violations} violation${result.violations === 1 ? "" : "s"} · ${result.uncertain} for review`,
    "",
  ];
  for (const f of result.findings) {
    const resource = f.position ? `change #${f.position} · ${f.type} · ` : "";
    const detail = f.state === "fixed" ? "Now meets the policy." : f.fix;
    lines.push(`- ${resource}${f.id} [${f.state}] ${f.field || ""} ${detail}`.trimEnd());
  }
  lines.push("", "Only the listed Azure controls were evaluated. Review other changes separately.");
  return lines.join("\n");
}
