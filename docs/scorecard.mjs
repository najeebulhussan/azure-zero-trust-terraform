// Draw a fixed-size, self-contained PNG. Only the score, answers and set link are used.
export function drawCard(canvas, score, marks, url) {
  const ctx = canvas.getContext("2d");
  canvas.width = 1200;
  canvas.height = 630;
  const mint = "#59e8b9",
    red = "#ff9079",
    white = "#eef4ff";
  ctx.fillStyle = "#0a1424";
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = "#1b3048";
  for (let i = 0; i < 1200; i += 32) for (let j = 0; j < 630; j += 32) ctx.fillRect(i, j, 2, 2);
  function label(value, x, y, size, color, weight = 700) {
    ctx.fillStyle = color;
    ctx.font = weight + " " + size + "px system-ui,sans-serif";
    ctx.fillText(value, x, y);
    return x + ctx.measureText(value).width;
  }
  label("AZURE ZERO TRUST   /   TERRAFORM", 70, 92, 26, "#9dc5ff");
  const a = label("Apply", 64, 230, 104, mint, 800);
  const b = label(" or ", a, 230, 104, white, 800);
  label("Block?", b, 230, 104, red, 800);
  label(score === null ? "Five changes. Your call." : "My review score", 70, 326, 49, white);
  marks.forEach((ok, i) => {
    const x = 70 + 135 * i;
    ctx.fillStyle = ok === null ? "#223957" : ok ? mint : red;
    ctx.beginPath();
    ctx.roundRect(x, 390, 116, 74, 14);
    ctx.fill();
    const t = ok === null ? "?" : ok ? "✓" : "×";
    label(t, x + 42, 441, 39, ok === null ? white : "#0a1424");
  });
  label(score === null ? "?/5" : score + "/5", 846, 456, 143, white, 800);
  label(url.replace(/^https?:\/\//, ""), 70, 565, 26, "#adc7e9", 500);
}
export function saveCard(score, marks, url) {
  const canvas = document.createElement("canvas");
  drawCard(canvas, score, marks, url);
  const link = document.createElement("a");
  link.download = "apply-or-block-" + score + "-of-5.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}
