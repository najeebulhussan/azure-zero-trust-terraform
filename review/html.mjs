import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const source = (name) =>
  readFileSync(new URL("ui/" + name, import.meta.url), "utf8")
    .replace(/\r\n/g, "\n")
    .trim();
const fingerprint = (text) => "'sha256-" + createHash("sha256").update(text).digest("base64") + "'";

// Only pass the allowlisted result of comparePlans. Exclude paths, timestamps,
// plan metadata and provider values. Use no remote fonts or runtime imports.
export function renderReport(reports, { sample = false } = {}) {
  const css = source("report.css"),
    js = source("report.js");
  const data = JSON.stringify({ reports, sample }).replaceAll("<", "\\u003c");
  const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; style-src ${fingerprint(css)}; script-src ${fingerprint(js)}`;
  const section = sample
    ? `<a class="home" href="https://najeebulhussan.github.io/azure-zero-trust-terraform/">Play Apply or Block? &#8599;</a>`
    : "";
  const template = sample
    ? source("report.html")
    : source("report.html").replace(
        /<details id="guide"[\s\S]*?<\/details>/,
        '<span id="guide" hidden></span>',
      );
  const slots = { css, js, data, policy, section, label: sample ? "Synthetic data" : "Offline report" };
  return (
    template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
      if (!Object.hasOwn(slots, name)) throw new Error("Invalid report slot");
      return slots[name];
    }) + "\n"
  );
}
