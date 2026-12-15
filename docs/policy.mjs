// Runs identically in the synthetic browser challenge and the local Node CLI.
// Never carry raw plan content into findings. A position is one-based in resource_changes.
const isRecord = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const hasUnknown = (x) =>
  x === true || (!!x && typeof x === "object" && Object.values(x).some(hasUnknown));
const test = (id, field, wanted, fix) => ({ id, field, wanted, fix });

export const controls = {
  azurerm_key_vault: [
    test("KV01", "public_network_access_enabled", false, "Disable public network access to the vault."),
    test("KV02", "purge_protection_enabled", true, "Keep purge protection enabled."),
    test("KV03", "rbac_authorization_enabled", true, "Use Azure RBAC for vault authorization."),
  ],
  azurerm_container_registry: [
    test("ACR01", "public_network_access_enabled", false, "Keep the registry on Private Link."),
    test("ACR02", "admin_enabled", false, "Disable the shared registry administrator."),
    test("ACR03", "anonymous_pull_enabled", false, "Require an authenticated identity for image pulls."),
    test("ACR04", "network_rule_bypass_option", "None", "Disable trusted service network bypass."),
  ],
  azurerm_linux_virtual_machine: [
    test("VM01", "disable_password_authentication", true, "Keep password authentication disabled."),
    test("VM02", "secure_boot_enabled", true, "Enable secure boot on a compatible image and VM size."),
    test("VM03", "vtpm_enabled", true, "Keep the virtual TPM enabled."),
  ],
  azurerm_subnet: [
    test("NET01", "default_outbound_access_enabled", false, "Disable implicit outbound access."),
    test(
      "NET02",
      "private_endpoint_network_policies",
      ["NetworkSecurityGroupEnabled", "Enabled"],
      "Enable NSG enforcement for private endpoints on this subnet.",
    ),
  ],
};

const ssh = {
  id: "NSG01",
  field: "source_address_prefix",
  fix: "Restrict inbound TCP 22 to one private IPv4 host or remove the allow rule.",
};
const deny = {
  id: "NSG02",
  field: "security_rule",
  fix: "Keep explicit wildcard inbound and outbound deny rules in the inline NSG.",
};

function privateHost(value) {
  if (typeof value !== "string" || !/^\d+(\.\d+){3}(\/32)?$/.test(value)) return false;
  const parts = value.split("/")[0].split(".");
  if (!parts.every((p) => Number(p) <= 255 && String(Number(p)) === p)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function values(rule, field) {
  const singular = rule[field],
    plural = rule[field + (field.endsWith("prefix") ? "es" : "s")];
  if (plural != null && !Array.isArray(plural)) return [];
  return [singular, ...(plural || [])].filter((x) => x != null && x !== "");
}

function sshRule(rule) {
  if (!isRecord(rule)) return "unknown";
  const [direction, access, protocol] = [rule.direction, rule.access, rule.protocol].map((v) =>
    typeof v === "string" ? v.toLowerCase() : "",
  );
  if (direction === "outbound" || access === "deny" || ["udp", "icmp", "ah", "esp"].includes(protocol))
    return "ok";
  if (direction !== "inbound" || access !== "allow" || !["tcp", "*"].includes(protocol))
    return "unknown";
  const ports = values(rule, "destination_port_range");
  if (!ports.length) return "unknown";
  let includesSSH = false;
  for (const port of ports) {
    if (port === "*") {
      includesSSH = true;
      continue;
    }
    if (!/^\d+(-\d+)?$/.test(String(port))) return "unknown";
    const [start, end = start] = String(port).split("-").map(Number);
    if (start > end || end > 65535) return "unknown";
    if (start <= 22 && end >= 22) includesSSH = true;
  }
  if (!includesSSH) return "ok";
  const sources = values(rule, "source_address_prefix");
  if (!sources.length) return "unknown";
  return sources.length === 1 && privateHost(sources[0]) ? "ok" : "bad";
}

export function inspect(type, obj, mask) {
  if (Object.hasOwn(controls, type))
    return controls[type].map(({ id, field, wanted, fix }) => {
      const value = obj[field];
      const options = Array.isArray(wanted) ? wanted : [wanted];
      const unknown = mask === true || hasUnknown(mask?.[field]) || typeof value !== typeof options[0];
      return { id, field, fix, state: unknown ? "unknown" : options.includes(value) ? "ok" : "bad" };
    });
  const inline = type === "azurerm_network_security_group";
  const rules = inline ? obj.security_rule : [obj];
  const unknown =
    mask === true ||
    (inline
      ? hasUnknown(mask?.security_rule)
      : Object.entries(mask || {}).some(
          ([k, v]) =>
            /^(access|direction|protocol|source_address_prefix|destination_port_range)/.test(k) &&
            hasUnknown(v),
        ));
  if (unknown || !Array.isArray(rules))
    return (inline ? [ssh, deny] : [ssh]).map((x) => ({ ...x, state: "unknown" }));
  const results = rules.map(sshRule);
  const checks = [
    { ...ssh, state: results.includes("bad") ? "bad" : results.includes("unknown") ? "unknown" : "ok" },
  ];
  if (inline) {
    const complete = ["Inbound", "Outbound"].every((direction) =>
      rules.some(
        (r) =>
          r?.direction === direction &&
          r.access === "Deny" &&
          r.protocol === "*" &&
          r.source_port_range === "*" &&
          r.destination_port_range === "*" &&
          r.source_address_prefix === "*" &&
          r.destination_address_prefix === "*",
      ),
    );
    checks.push({ ...deny, state: complete ? "ok" : "bad" });
  }
  return checks;
}

function invalid() {
  throw new TypeError("Expected a complete Terraform show -json plan in format 1.x.");
}
const supported = new Set([
  ...Object.keys(controls),
  "azurerm_network_security_group",
  "azurerm_network_security_rule",
]);
const actions = new Set([
  "no-op",
  "create",
  "update",
  "delete",
  "delete,create",
  "create,delete",
  "forget",
  "create,forget",
]);

export function supports(resource) {
  return resource.mode === "managed" && supported.has(resource.type);
}

export function review(plan) {
  if (
    !isRecord(plan) ||
    typeof plan.format_version !== "string" ||
    !/^1\.\d+$/.test(plan.format_version) ||
    !Array.isArray(plan.resource_changes) ||
    plan.errored === true
  )
    invalid();
  const findings = [];
  let covered = 0,
    skipped = 0,
    passed = 0;
  if (plan.complete === false || plan.deferred_changes?.length) {
    findings.push({
      id: "PLAN01",
      state: "review",
      fix: "Resolve deferred changes and run a complete plan.",
    });
  }
  plan.resource_changes.forEach((r, index) => {
    if (
      !isRecord(r) ||
      typeof r.type !== "string" ||
      !["managed", "data", "ephemeral"].includes(r.mode) ||
      !isRecord(r.change) ||
      !Array.isArray(r.change.actions)
    )
      invalid();
    if (!supports(r)) {
      skipped++;
      return;
    }
    const { before, after, actions: ops, after_unknown: mask } = r.change;
    if (!ops.every((op) => typeof op === "string" && !op.includes(",")) || !actions.has(ops.join(",")))
      invalid();
    const base = { position: index + 1, type: r.type };
    if (ops.length === 1 && ["delete", "forget"].includes(ops[0])) {
      findings.push({
        ...base,
        id: "PLAN02",
        state: "review",
        fix: "Check removal of this managed resource and its dependencies.",
      });
      return;
    }
    if (!isRecord(after) || (mask != null && mask !== true && mask !== false && !isRecord(mask)))
      invalid();
    covered++;
    const old = isRecord(before) ? inspect(r.type, before, {}) : [];
    for (const { id, field, fix, state } of inspect(r.type, after, mask)) {
      const previous = old.find((c) => c.id === id)?.state;
      if (state === "ok") passed++;
      if (state === "ok" && previous !== "bad") continue;
      const change =
        state === "unknown"
          ? "review"
          : state === "ok"
            ? "fixed"
            : previous === "bad"
              ? "existing"
              : previous === "ok" || (ops[0] === "create" && ops.length === 1)
                ? "new"
                : "violation";
      findings.push({ ...base, id, field, state: change, fix });
    }
  });
  if (!covered)
    findings.push({
      id: "PLAN03",
      state: "review",
      fix: "No supported planned resources were available to check.",
    });
  const violations = findings.filter((f) => ["new", "existing", "violation"].includes(f.state)).length;
  const uncertain = findings.filter((f) => f.state === "review").length;
  return {
    verdict: violations ? "BLOCK" : uncertain ? "REVIEW" : "PASS",
    covered,
    skipped,
    passed,
    violations,
    uncertain,
    findings,
  };
}
