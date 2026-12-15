import { selectCases } from "./cases.mjs";
import { saveCard } from "./scorecard.mjs";

const $ = (id) => document.getElementById(id);
const buttons = document.querySelectorAll(".choice");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const seedValue = Number(new URLSearchParams(location.search).get("set"));
let seed = Number.isInteger(seedValue) && seedValue >= 0 && seedValue <= 4294967295 ? seedValue : 0;
let deck = selectCases(seed),
  picks = [],
  position = 0,
  finished = false;
const correct = (i) => picks[i] === deck[i].result.verdict;
const score = () => picks.filter((_, i) => correct(i)).length;
const url = () => location.origin + location.pathname + (seed ? "?set=" + seed : "");
const text = (id, value) => {
  $(id).textContent = value;
};
const icons = {
  container_registry: "M16 2 29 9v14l-13 7L3 23V9zm0 14L3 9m13 7 13-7m-13 7v14M9 6l13 7v6",
  key_vault: "M8 14v-4a8 8 0 0 1 16 0v4M5 14h22v15H5zm11 6v4",
  linux_virtual_machine: "M3 5h26v19H3zM10 29h12m-6-5v5M9 11l4 4-4 4m8 0h6",
  subnet: "M11 3h10v7H11zM4 22h9v7H4zm15 0h9v7h-9zM16 10v6m-8 6v-6h16v6",
  network_security_rule: "M16 2 28 7v7q0 10-12 16Q4 24 4 14V7zM10 15l4 4 8-8",
};
function node(tag, content, cls) {
  const n = document.createElement(tag);
  n.textContent = content;
  if (cls) n.className = cls;
  return n;
}
function animate(el) {
  if (!reduced.matches && window.gsap) {
    gsap.fromTo(
      el,
      { opacity: 0.35, y: 9, scale: 0.99 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.38,
        ease: "power3.out",
        overwrite: true,
        clearProps: "transform,opacity",
      },
    );
  }
}
function focus(id) {
  $(id).focus({ preventScroll: true });
  const r = $(id).getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight - 65)
    $(id).scrollIntoView({ block: "center", behavior: reduced.matches ? "instant" : "smooth" });
}
function progress() {
  text("round", finished ? "Complete" : `Round ${position + 1} / 5`);
  text("score", `Score ${score()} / 5`);
  document
    .querySelector(".track")
    .replaceChildren(
      ...deck.map((_, i) =>
        node(
          "span",
          "",
          i < picks.length ? (correct(i) ? "hit" : "miss") : i === position ? "active" : "",
        ),
      ),
    );
}
function paint(move = true) {
  $("game").hidden = false;
  $("review").hidden = false;
  $("summary").hidden = true;
  $("choices").hidden = false;
  $("feedback").hidden = true;
  $("linkText").hidden = true;
  text("notice", "");
  const c = deck[position];
  text("kind", c.label);
  text("change", c.title);
  text("type", c.type);
  const asset = c.type.slice(8);
  $("icon").innerHTML = `<svg viewBox="0 0 32 32"><path d="${icons[asset]}"/></svg>`;
  const rows = [];
  const width = Math.max(...c.fields.map((f) => f.length));
  function row(field, value, style = "") {
    const line = node("div", "", "row " + style);
    const code = node("code", field.padEnd(width) + " = ");
    code.append(node("b", JSON.stringify(value)));
    const mark = node("span", style === "out" ? "−" : style === "in" ? "+" : "", "mark");
    if (style) mark.setAttribute("aria-label", style === "out" ? "Removed" : "Added");
    line.append(node("span", rows.length + 1, "line"), mark, code);
    rows.push(line);
  }
  for (const field of c.fields) {
    if (c.before[field] === c.after[field]) row(field, c.after[field]);
    else {
      row(field, c.before[field], "out");
      row(field, c.after[field], "in");
    }
  }
  $("diff").replaceChildren(...rows);
  progress();
  if (move) {
    animate($("review"));
    focus("change");
  }
}
function choose(choice) {
  if (finished || picks.length !== position || $("guide").open) return;
  picks.push(choice);
  const c = deck[position],
    right = correct(position);
  const answer = c.result.verdict === "PASS" ? "Apply" : "Block";
  text("verdict", `${right ? "Correct" : "Missed"} · ${answer}`);
  $("verdict").className = right ? "right" : "wrong";
  text("explain", c.reason);
  text("next", position === 4 ? "See score →" : "Next change →");
  $("choices").hidden = true;
  $("feedback").hidden = false;
  progress();
  animate($("feedback"));
  focus("verdict");
}
function finish() {
  finished = true;
  progress();
  $("review").hidden = true;
  $("summary").hidden = false;
  $("copyText").hidden = true;
  text("status", "");
  text("total", score() + "/5");
  text("outcome", score() === 5 ? "Perfect review." : score() >= 3 ? "Good calls." : "Review complete.");
  text("message", "Open any decision to see why it passed or failed.");
  $("recap").replaceChildren(
    ...deck.map((c, i) => {
      const detail = document.createElement("details"),
        title = document.createElement("summary");
      const grade = correct(i) ? "Correct" : "Missed";
      title.append(node("span", grade, correct(i) ? "right" : "wrong"), node("span", c.title));
      const verdict = c.result.verdict === "PASS" ? "Apply" : "Block";
      detail.append(title, node("p", verdict + " · " + c.reason));
      return detail;
    }),
  );
  animate($("summary"));
  focus("outcome");
}
function advance() {
  if (finished || picks.length !== position + 1) return;
  if (position === 4) finish();
  else {
    position++;
    paint();
  }
}
async function copy(value, status, fallback) {
  $(fallback).hidden = true;
  try {
    await navigator.clipboard.writeText(value);
    text(status, "Copied to clipboard.");
  } catch {
    text(status, "Select and copy the text below.");
    $(fallback).hidden = false;
    $(fallback).value = value;
    $(fallback).select();
  }
}
buttons.forEach((b) => (b.onclick = () => choose(b.dataset.choice)));
$("help").onclick = () => $("guide").showModal();
$("next").onclick = advance;
$("again").onclick = () => {
  const previous = seed;
  do {
    seed = crypto.getRandomValues(new Uint32Array(1))[0];
  } while (!seed || seed === previous);
  history.replaceState(null, "", url());
  deck = selectCases(seed);
  position = 0;
  picks = [];
  finished = false;
  paint();
};
$("share").onclick = () =>
  copy(
    `I scored ${score()}/5 on Apply or Block? Can you beat my Azure Terraform review? ${url()}`,
    "status",
    "copyText",
  );
$("challenge").onclick = () => copy(url(), "notice", "linkText");
$("save").onclick = () =>
  saveCard(
    score(),
    deck.map((_, i) => correct(i)),
    url(),
  );
document.addEventListener("keydown", (e) => {
  if (
    e.repeat ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    $("guide").open ||
    finished ||
    e.target.closest("textarea,input,summary,dialog") ||
    (location.hash === "#local" && $("game").getBoundingClientRect().bottom < 0)
  )
    return;
  if (e.key.toLowerCase() === "a" || e.key.toLowerCase() === "b") {
    e.preventDefault();
    choose(e.key.toLowerCase() === "a" ? "PASS" : "BLOCK");
  } else if (e.key === "Enter" && e.target === $("verdict")) {
    e.preventDefault();
    advance();
  }
});
paint(false);
window.addEventListener("load", () => {
  if (reduced.matches || !window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  gsap.matchMedia().add("(min-width: 900px) and (prefers-reduced-motion: no-preference)", () => {
    ScrollTrigger.create({
      trigger: ".local",
      start: "top 38%",
      end: "+=68",
      pin: ".intro",
      pinSpacing: false,
    });
    gsap.from(".steps details", {
      scrollTrigger: { trigger: ".steps", start: "top 95%" },
      opacity: 0.4,
      y: 24,
      scale: 0.97,
      stagger: 0.09,
      duration: 0.65,
      ease: "power3.out",
      clearProps: "transform,opacity",
    });
  });
});
