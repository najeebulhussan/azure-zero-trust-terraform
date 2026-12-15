(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { reports, sample } = JSON.parse($("data").textContent);
  const names = {
    new: "New",
    existing: "Existing",
    fixed: "Fixed",
    review: "Review",
    unverified: "Unverified",
  };
  const outcomes = { ok: "Pass", bad: "Fail", unknown: "Unknown", absent: "Not present" };
  const colors = { ok: "#57dabb", bad: "#ff9984", unknown: "#ffd784", absent: "#9bb6d9" };
  const resources = {
    azurerm_container_registry: "Container Registry",
    azurerm_key_vault: "Key Vault",
    azurerm_network_security_group: "Network security group",
    azurerm_network_security_rule: "Network security rule",
    azurerm_linux_virtual_machine: "Linux VM",
    azurerm_subnet: "Subnet",
  };
  const el = (tag, content, cls) => {
    const node = document.createElement(tag);
    if (content != null) node.textContent = content;
    if (cls) node.className = cls;
    return node;
  };
  const quant = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  let report,
    filter = "all",
    page = 0;
  const perPage = 25;
  function diagram() {
    const svg = $("flow");
    svg.replaceChildren();
    function draw(tag, params = {}, text = "", parent = svg) {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, val] of Object.entries(params)) node.setAttribute(key, val);
      if (text) node.textContent = text;
      parent.append(node);
      return node;
    }
    const items = report.findings.filter((f) => f.before && f.after);
    const desc = [];
    draw("text", { x: 0, y: 16, class: "axis" }, "BASELINE");
    draw("text", { x: 500, y: 16, class: "axis", "text-anchor": "end" }, "CANDIDATE");
    if (!items.length) {
      draw(
        "text",
        { x: 250, y: 94, "text-anchor": "middle", class: "empty" },
        "No individual control transitions",
      );
      draw("title", { id: "flowTitle" }, "No individual control transitions");
    } else {
      const left = ["bad", "ok", "unknown", "absent"],
        right = ["ok", "bad", "unknown"];
      const count = (side, key) => items.filter((x) => x[side] === key).length;
      const groups = (side, keys) => keys.filter((k) => count(side, k));
      const a = groups("before", left),
        b = groups("after", right);
      // Scale both banks equally. Unchanged passes and plan-level warnings stay outside.
      const gap = 26,
        unit = (138 - (Math.max(a.length, b.length) - 1) * gap) / items.length;
      function bank(keys, side, x) {
        const y = new Map();
        let top = 31 + (138 - items.length * unit - gap * (keys.length - 1)) / 2;
        for (const k of keys) {
          const n = count(side, k),
            height = n * unit;
          y.set(k, top);
          draw("rect", { x, y: top, width: 7, height: Math.max(0.7, height), fill: colors[k], rx: 2 });
          draw(
            "text",
            {
              x: side === "before" ? 0 : 500,
              y: top + height / 2 + 5,
              "text-anchor": side === "before" ? "start" : "end",
              fill: colors[k],
              class: "value",
            },
            (n > 999 ? new Intl.NumberFormat("en", { notation: "compact" }).format(n) : n) +
              " " +
              (k === "absent" ? "absent" : outcomes[k].toLowerCase()),
          );
          top += height + gap;
        }
        return y;
      }
      const start = bank(a, "before", 119),
        end = bank(b, "after", 374);
      for (const src of a)
        for (const dst of b) {
          const total = items.filter((f) => f.before === src && f.after === dst).length;
          if (!total) continue;
          const from = start.get(src),
            to = end.get(dst),
            h = total * unit;
          const label = total + " from " + outcomes[src] + " to " + outcomes[dst];
          desc.push(label);
          const path = draw("path", {
            d: `M126 ${from} C235 ${from} 265 ${to} 374 ${to} v${h} C265 ${to + h} 235 ${from + h} 126 ${from + h} Z`,
            fill: colors[dst],
            class: "stream",
          });
          draw("title", {}, label, path);
          start.set(src, from + h);
          end.set(dst, to + h);
        }
      draw("title", { id: "flowTitle" }, desc.join(". "));
    }
    const other = report.findings.length - items.length;
    $("flowNote").textContent = other
      ? quant(other, "scope item") + " listed separately below."
      : "Unchanged passes are excluded.";
  }
  function overview() {
    const { verdict, baseline, candidate, counts } = report;
    const tag = $("verdict");
    tag.className = "tag " + verdict;
    tag.textContent = verdict;
    const same = baseline.violations === candidate.violations;
    $("headline").textContent =
      verdict === "PASS"
        ? "All evaluated controls pass."
        : verdict === "REVIEW"
          ? "More evidence needed."
          : same && counts.new
            ? "Same count. New failures."
            : quant(candidate.violations, "violation") + " in this plan.";
    $("reason").textContent =
      (same
        ? quant(baseline.violations, "violation") + " in each plan. "
        : "Violations went from " + baseline.violations + " to " + candidate.violations + ". ") +
      (verdict === "REVIEW"
        ? `Check ${quant(counts.review, "item")} before approving.`
        : verdict === "PASS"
          ? `${counts.fixed} fixed. Verify skipped resources separately.`
          : `${counts.new} new, ${counts.existing} existing, ${counts.fixed} fixed.` +
            (counts.unverified ? ` ${counts.unverified} with an unknown baseline.` : "") +
            (counts.review ? ` ${counts.review} for review.` : ""));
    const stats = [
      ["Evaluated", baseline.covered + " → " + candidate.covered],
      ["Skipped", baseline.skipped + " → " + candidate.skipped],
      ["Matched", report.matched],
      ["Moved", report.moved],
      ["Added", report.added],
      ["Removed or missing", report.removed],
    ];
    $("coverage").replaceChildren(
      ...stats.map(([label, val]) => {
        const item = el("div");
        item.append(el("span", label), el("strong", val));
        return item;
      }),
    );
    diagram();
  }
  function position(value) {
    return value ? "#" + value : "—";
  }
  function outcome(f, side) {
    const node = el("span", null, "outcome");
    const isBase = side === "before";
    node.append(el("span", isBase ? "Baseline" : "Candidate", "mobile"));
    const state = f[side];
    node.append(
      el("span", outcomes[state] || "—", "dot " + (state || "none")),
      el("span", position(isBase ? f.baselinePosition : f.position), "ref"),
    );
    return node;
  }
  function item(f) {
    const details = el("details", null, "finding");
    const header = el("summary", null, "columns");
    const info = el("span", null, "identity");
    info.append(
      el("strong", resources[f.type] || "Plan coverage"),
      el("code", f.id + (f.field ? " · " + f.field : "")),
    );
    header.append(
      el("span", names[f.state], "state " + f.state),
      info,
      outcome(f, "before"),
      outcome(f, "after"),
      el("span", null, "toggle"),
    );
    const body = el("div", null, "detail");
    body.append(el("p", f.fix));
    if (f.moved)
      body.append(el("p", "Matched through Terraform’s previous address. The resource moved.", "hint"));
    if (f.state === "unverified")
      body.append(
        el(
          "p",
          "The candidate fails this check. The baseline was unknown, so the failure cannot be dated.",
          "hint",
        ),
      );
    if (f.type) body.append(el("code", f.type));
    details.append(header, body);
    return details;
  }
  function selection() {
    const q = $("query").value.trim().toLowerCase();
    return report.findings.filter(
      (f) =>
        (filter === "all" || filter === f.state) &&
        [f.field, f.id, f.fix, f.type, resources[f.type], names[f.state]]
          .join(" ")
          .toLowerCase()
          .includes(q),
    );
  }
  function list() {
    const rows = selection(),
      n = rows.length;
    const pages = Math.max(1, Math.ceil(n / perPage));
    page = Math.min(page, pages - 1);
    const view = rows.slice(page * perPage, (page + 1) * perPage);
    $("rows").replaceChildren(...view.map(item));
    if (!n)
      $("rows").append(
        el(
          "p",
          report.findings.length
            ? "Nothing matches your filters."
            : "No findings in the evaluated controls.",
          "emptyRows",
        ),
      );
    $("match").textContent = `Showing ${n} of ${quant(report.findings.length, "finding")}`;
    $("pager").hidden = pages === 1;
    $("previous").disabled = page === 0;
    $("next").disabled = page === pages - 1;
    $("page").textContent = `Page ${page + 1} of ${pages}`;
  }
  function choose(i) {
    report = reports[i];
    filter = "all";
    page = 0;
    $("query").value = "";
    $("notice").textContent = "";
    $("manual").hidden = true;
    document
      .querySelectorAll("[data-example]")
      .forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.example) === i)));
    const filters = [
      ["all", "All"],
      ...Object.entries(names).filter(([k]) => k !== "unverified" || report.counts[k]),
    ];
    $("filters").replaceChildren(
      ...filters.map(([key, name]) => {
        const n = key === "all" ? report.findings.length : report.counts[key];
        const btn = el("button", name + " " + n, key);
        btn.setAttribute("aria-pressed", String(key === filter));
        btn.onclick = () => {
          filter = key;
          page = 0;
          for (const sibling of $("filters").children)
            sibling.setAttribute("aria-pressed", String(sibling === btn));
          list();
        };
        return btn;
      }),
    );
    overview();
    list();
  }
  $("query").oninput = () => {
    page = 0;
    list();
  };
  $("previous").onclick = () => {
    page--;
    list();
    $("findingsTitle").scrollIntoView();
  };
  $("next").onclick = () => {
    page++;
    list();
    $("findingsTitle").scrollIntoView();
  };
  $("copy").onclick = async () => {
    const { baseline, candidate, counts, verdict } = report;
    const summary = `Azure policy · ${verdict}${sample ? " (synthetic)" : ""}\nViolations ${baseline.violations} → ${candidate.violations}\n${counts.new} new · ${counts.existing} existing · ${counts.unverified} unverified · ${counts.fixed} fixed · ${counts.review} for review\nCandidate resources evaluated: ${candidate.covered}. Skipped: ${candidate.skipped}.`;
    $("manual").hidden = true;
    try {
      await navigator.clipboard.writeText(summary);
      $("notice").textContent = "Summary copied.";
    } catch {
      $("notice").textContent = "Copy the selected summary.";
      $("manual").value = summary;
      $("manual").hidden = false;
      $("manual").select();
    }
  };
  $("json").onclick = () => {
    const blob = new Blob([JSON.stringify({ sample, ...report }, null, 2)], {
      type: "application/json",
    });
    const a = el("a");
    a.href = URL.createObjectURL(blob);
    a.download = "review-result.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $("print").onclick = () => window.print();
  // Always include the complete list when printing, even with a search or filter active.
  let saved;
  window.addEventListener("beforeprint", () => {
    if (saved) return;
    saved = [...$("rows").childNodes];
    $("rows").replaceChildren(
      ...report.findings.map((f) => {
        const d = item(f);
        d.open = true;
        return d;
      }),
    );
  });
  window.addEventListener("afterprint", () => {
    if (saved) $("rows").replaceChildren(...saved);
    saved = null;
  });
  $("scenarios").hidden = reports.length < 2;
  $("guide").hidden = !sample;
  document
    .querySelectorAll("[data-example]")
    .forEach((btn) => (btn.onclick = () => choose(Number(btn.dataset.example))));
  choose(0);
})();
