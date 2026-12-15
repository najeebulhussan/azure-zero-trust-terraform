import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { examplePlans } from "../../review/examples.mjs";
import { comparePlans } from "../../review/diff.mjs";
import { renderReport } from "../../review/html.mjs";

const root = await mkdtemp(join(tmpdir(), "offline report "));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const errors = [],
    requests = [];
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(6000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (req) => {
    if (!req.url().startsWith("file:")) requests.push(req.url());
  });
  const demo = new URL("../../docs/compare.html", import.meta.url).href;
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(demo);
    assert.equal(await page.locator("#verdict").innerText(), "BLOCK");
    assert.equal(await page.locator(".finding").count(), 5);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "overflow at " + width,
    );
    await page.locator("#filters .new").click();
    assert.equal(await page.locator(".finding").count(), 2);
    await page.locator("#query").fill("ACR02");
    assert.equal(await page.locator(".finding").count(), 1);
    await page.locator(".finding summary").click();
    assert.match(await page.locator(".detail").innerText(), /administrator/);
    await page.locator("#query").fill("no such rule");
    assert.equal(await page.locator(".emptyRows").isVisible(), true);
    await page.locator('[data-example="1"]').click();
    assert.equal(await page.locator("#verdict").innerText(), "PASS");
    await page.locator('[data-example="2"]').click();
    assert.equal(await page.locator("#verdict").innerText(), "REVIEW");
    assert.equal(await page.locator(".finding .review").count(), 2);
    console.log("Offline report passed at " + width + "px");
  }
  const dl = page.waitForEvent("download");
  await page.locator("#json").click();
  const file = await dl;
  const result = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.equal(result.verdict, "REVIEW");
  assert.equal(result.sample, true);
  const plans = examplePlans();
  const report = comparePlans(plans.baseline, plans.mixed);
  const path = join(root, "report.html");
  await writeFile(path, renderReport([report]));
  await page.goto(pathToFileURL(path).href);
  assert.equal(await page.locator("#scenarios").isVisible(), false);
  assert.equal(await page.locator("a").count(), 0);
  assert.equal(await page.locator("#verdict").innerText(), "BLOCK");
  await page.locator("#filters .fixed").click();
  const pdf = await page.pdf({ format: "A4" });
  assert.ok(pdf.length > 4096);
  assert.equal(await page.locator(".finding").count(), 2);
  const entry = plans.mixed.resource_changes[1];
  for (let i = 0; i < 55; i++)
    plans.mixed.resource_changes.push({ ...entry, address: entry.address + "." + i });
  await writeFile(path, renderReport([comparePlans(plans.baseline, plans.mixed)]));
  await page.reload();
  assert.equal(await page.locator(".finding").count(), 25);
  await page.locator("#next").click();
  await page.locator("#next").click();
  assert.equal(await page.locator(".finding").count(), 10);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log(
    "Standalone HTML, filtering, pagination, JSON and print checks passed with network disabled",
  );
} finally {
  await browser.close();
  await rm(root, { recursive: true, force: true });
}
