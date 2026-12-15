import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { cases, selectCases } from "../docs/cases.mjs";
import { review, controls } from "../docs/policy.mjs";

const planOf = (i = 0) => structuredClone(cases[i].plan);
const rule = (patch) => {
  const p = planOf(9);
  Object.assign(p.resource_changes[0].change.after, patch);
  return review(p);
};
const cli = (data, ...args) =>
  spawnSync(process.execPath, ["review/cli.mjs", ...args], { input: data, encoding: "utf8" });

test("all challenge verdicts match the independent answer key", () => {
  assert.deepEqual(
    cases.map((c) => c.result.verdict),
    "BPBPBBPBPPBP".split("").map((x) => (x === "P" ? "PASS" : "BLOCK")),
  );
  for (const c of cases) {
    const edits = Object.keys(c.after).filter((k) => c.after[k] !== c.before[k]);
    assert.equal(edits.length, 1);
    assert.ok(c.fields.includes(edits[0]));
    assert.equal(c.result.uncertain, 0);
  }
});
test("each challenge link reproduces five distinct, mixed decisions", () => {
  for (let seed = 0; seed < 1000; seed++) {
    const round = selectCases(seed);
    assert.deepEqual(round, selectCases(seed));
    assert.equal(new Set(round).size, 5);
    assert.equal(new Set(round.map((c) => c.result.verdict)).size, 2);
  }
});
test("each missing, mistyped or computed field needs review", () => {
  for (const [type, rules] of Object.entries(controls)) {
    const base = cases.find((c) => c.type === type && c.result.verdict === "PASS");
    for (const { field } of rules) {
      for (const unknown of ["missing", "mask", "object"]) {
        const p = structuredClone(base.plan),
          change = p.resource_changes[0].change;
        if (unknown === "mask") change.after_unknown[field] = true;
        else if (unknown === "object") change.after[field] = {};
        else delete change.after[field];
        assert.equal(review(p).verdict, "REVIEW", field);
      }
    }
  }
});
test("distinguishes existing, new, fixed and replacement changes", () => {
  const p = planOf(),
    change = p.resource_changes[0].change;
  assert.equal(review(p).findings[0].state, "new");
  change.before = { ...change.after };
  assert.equal(review(p).findings[0].state, "existing");
  change.actions = ["delete", "create"];
  change.after.admin_enabled = false;
  assert.equal(review(p).findings[0].state, "fixed");
  assert.equal(review(p).verdict, "PASS");
});
test("explicitly reports skipped resources and holds plans with no coverage", () => {
  const p = planOf(1);
  p.resource_changes.push({
    mode: "data",
    type: "azurerm_client_config",
    change: { actions: ["read"] },
  });
  p.resource_changes.push({ mode: "managed", type: "terraform_data", change: { actions: ["create"] } });
  assert.equal(review(p).skipped, 2);
  p.resource_changes.shift();
  assert.equal(review(p).verdict, "REVIEW");
  assert.equal(review({ ...p, resource_changes: [] }).verdict, "REVIEW");
});
test("deletion, deferred changes and incomplete plans require review", () => {
  const p = planOf(1);
  for (const extra of [{ complete: false }, { deferred_changes: [{}] }])
    assert.equal(review({ ...p, ...extra }).verdict, "REVIEW");
  for (const op of ["delete", "forget"]) {
    p.resource_changes[0].change = { actions: [op], after: null };
    assert.equal(review(p).findings[0].id, "PLAN02");
  }
});
test("SSH checks handle private bounds, plural ranges and wildcards", () => {
  for (const ip of ["172.16.0.1", "172.31.255.255/32", "192.168.1.5", "10.3.4.5/32"])
    assert.equal(rule({ source_address_prefix: ip }).verdict, "PASS");
  for (const ip of [
    "172.32.0.1",
    "10.0.1.0/24",
    "0.0.0.0/0",
    "*",
    "Internet",
    "::/0",
    "10.999.1.1",
    "10.1.01.1",
  ])
    assert.equal(rule({ source_address_prefix: ip }).verdict, "BLOCK");
  assert.equal(
    rule({
      protocol: "*",
      destination_port_range: null,
      destination_port_ranges: ["80", "21-23"],
      source_address_prefix: null,
      source_address_prefixes: ["10.0.0.1", "10.0.0.2"],
    }).verdict,
    "BLOCK",
  );
  assert.equal(
    rule({ protocol: "Tcp", destination_port_range: "*", source_address_prefix: "*" }).verdict,
    "BLOCK",
  );
  assert.equal(rule({ protocol: "Udp", source_address_prefix: "*" }).verdict, "PASS");
  assert.equal(rule({ destination_port_range: "unknown" }).verdict, "REVIEW");
});
test("inline NSGs need both explicit denials and reject wide SSH", () => {
  const p = planOf(9),
    resource = p.resource_changes[0];
  const allow = resource.change.after;
  resource.type = "azurerm_network_security_group";
  const rules = ["Inbound", "Outbound"].map((direction) => ({
    direction,
    access: "Deny",
    protocol: "*",
    destination_port_range: "*",
    source_port_range: "*",
    source_address_prefix: "*",
    destination_address_prefix: "*",
  }));
  resource.change.after = { security_rule: rules };
  assert.equal(review(p).verdict, "PASS");
  rules.push({ ...allow, source_address_prefix: "Internet" });
  assert.equal(review(p).findings[0].id, "NSG01");
  rules.pop();
  rules.pop();
  assert.equal(review(p).findings[0].id, "NSG02");
  resource.change.after_unknown = { security_rule: [{ source_address_prefix: true }] };
  assert.equal(review(p).verdict, "REVIEW");
});
test("invalid, errored, unsupported or malformed plans never pass", () => {
  for (const p of [
    {},
    null,
    { ...planOf(), format_version: "2.0" },
    { ...planOf(), errored: true },
    { ...planOf(), resource_changes: [{}] },
    {
      ...planOf(),
      resource_changes: [{ ...planOf().resource_changes[0], change: { actions: ["update"] } }],
    },
  ])
    assert.throws(() => review(p));
});
test("CLI exit codes and report formats remain stable", () => {
  const unknown = planOf(1);
  unknown.complete = false;
  for (const [p, code] of [
    [planOf(), 2],
    [planOf(1), 0],
    [unknown, 3],
    [{}, 1],
  ]) {
    const result = cli(JSON.stringify(p), "--json");
    assert.equal(result.status, code);
    if (code !== 1) assert.deepEqual(JSON.parse(result.stdout), review(p));
  }
  assert.match(cli(JSON.stringify(planOf()), "--markdown").stdout, /## Azure policy · BLOCK/);
});
test("no secrets, untrusted resource labels, filenames or parser excerpts are emitted", () => {
  const p = planOf();
  p.variables = { password: { value: "SENTINEL" } };
  p.resource_changes[0].address = "SENTINEL";
  p.resource_changes[0].change.after.admin_enabled = "SENTINEL";
  for (const args of [[], ["--markdown"], ["--json"], ["SENTINEL.json"]]) {
    for (const input of [JSON.stringify(p), '{"key":SENTINEL}']) {
      const result = cli(input, ...args);
      assert.doesNotMatch(result.stdout + result.stderr, /SENTINEL/);
      assert.notEqual(result.status, 0);
    }
  }
});
