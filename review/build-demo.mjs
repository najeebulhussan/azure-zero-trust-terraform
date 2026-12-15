import { readFileSync, writeFileSync } from "node:fs";
import { renderReport } from "./html.mjs";
import { demos } from "./examples.mjs";

const dest = new URL("../docs/compare.html", import.meta.url);
const html = renderReport(demos(), { sample: true });
if (process.argv.includes("--check")) {
  if (readFileSync(dest, "utf8").replace(/\r\n/g, "\n") !== html) {
    console.error("Run node review/build-demo.mjs after updating the demo or its policy.");
    process.exitCode = 1;
  }
} else writeFileSync(dest, html);
