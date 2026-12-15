import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";

const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname.slice(1) || "index.html";
  const mime = {
    html: "text/html",
    mjs: "text/javascript",
    css: "text/css",
    svg: "image/svg+xml",
    png: "image/png",
  }[path.split(".").pop()];
  if (!/^[a-z.-]+$/.test(path) || !mime) return res.writeHead(404).end();
  try {
    const data = await readFile(new URL("../../docs/" + path, import.meta.url));
    res.writeHead(200, { "content-type": mime + "; charset=utf-8" }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const errors = [];
  for (const width of [320, 390, 768, 1024, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      reducedMotion: "reduce",
      permissions: ["clipboard-read", "clipboard-write"],
    });
    page.on("pageerror", (err) => errors.push(String(err)));
    // The game must still work if the optional animation and font CDNs fail.
    await page.route("**/*", (route) =>
      route
        .request()
        .url()
        .startsWith(origin + "/")
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin);
    await page.locator("#game").waitFor();
    await page.locator("#help").click();
    await page.keyboard.press("Escape");
    for (const [index, key] of ["b", "a", "b", "a", "b"].entries()) {
      assert.equal(
        await page
          .locator("#round")
          .innerText()
          .then((s) => s.toLowerCase()),
        "round " + (index + 1) + " / 5",
      );
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "overflow at " + width,
      );
      if (width === 1440) await page.keyboard.press(key);
      else await page.locator(key === "a" ? ".apply" : ".block").click();
      await page.locator("#feedback").waitFor();
      assert.match(await page.locator("#verdict").innerText(), /Correct/);
      if (width === 1440) await page.keyboard.press("Enter");
      else await page.locator("#next").click();
    }
    assert.equal(await page.locator("#total").innerText(), "5/5");
    await page.locator("#share").click();
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("Copied"));
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /5\/5/);
    const download = page.waitForEvent("download");
    await page.locator("#save").click();
    const result = await download;
    assert.equal(result.suggestedFilename(), "apply-or-block-5-of-5.png");
    assert.equal(await result.failure(), null);
    await page.locator("#again").click();
    assert.match(page.url(), /\?set=\d+/);
    const first = await page.locator("#change").innerText();
    await page.reload();
    await page.locator("#game").waitFor();
    assert.equal(await page.locator("#change").innerText(), first);
    await page.goto(origin);
    await page.locator(".apply").click();
    assert.match(await page.locator("#verdict").innerText(), /Missed/);
    await page.close();
    console.log("Browser checks passed at " + width + "px");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.close();
}
