import { review } from "./policy.mjs";

// Small synthetic excerpts. Unchanged controls are included so the real gate
// evaluates complete policy inputs, even when the displayed diff is shorter.
const registry = {
  public_network_access_enabled: false,
  admin_enabled: false,
  anonymous_pull_enabled: false,
  network_rule_bypass_option: "None",
};
const vm = { disable_password_authentication: true, secure_boot_enabled: true, vtpm_enabled: true };
const vault = {
  public_network_access_enabled: false,
  rbac_authorization_enabled: true,
  purge_protection_enabled: true,
};
const subnet = {
  private_endpoint_network_policies: "NetworkSecurityGroupEnabled",
  default_outbound_access_enabled: false,
};
const ssh = {
  direction: "Inbound",
  access: "Allow",
  protocol: "Tcp",
  source_address_prefix: "10.99.0.5/32",
  destination_port_range: "22",
};

function scenario(label, title, type, before, patch, fields, reason) {
  const after = { ...before, ...patch };
  const resource = {
    type: "azurerm_" + type,
    mode: "managed",
    change: { actions: ["update"], before, after, after_unknown: {} },
  };
  const plan = { format_version: "1.2", resource_changes: [resource] };
  return {
    label,
    title,
    type: resource.type,
    before,
    after,
    fields,
    reason,
    plan,
    result: review(plan),
  };
}

export const cases = [
  scenario(
    "Container Registry",
    "Give the build team registry access",
    "container_registry",
    registry,
    { admin_enabled: true },
    ["public_network_access_enabled", "admin_enabled", "anonymous_pull_enabled"],
    "The registry stays private, but the admin switch enables a shared credential. Give the build identity only the registry permissions it needs.",
  ),
  scenario(
    "Linux VM",
    "Rotate the worker login policy",
    "linux_virtual_machine",
    { ...vm, disable_password_authentication: false },
    { disable_password_authentication: true },
    Object.keys(vm),
    "The double negative matters. Setting disable_password_authentication to true removes password sign-in. Verify the SSH key separately.",
  ),
  scenario(
    "Network security rule",
    "Consolidate the maintenance ports",
    "network_security_rule",
    { ...ssh, source_address_prefix: "VirtualNetwork", destination_port_range: "443" },
    { destination_port_range: "20-443" },
    ["source_address_prefix", "protocol", "destination_port_range"],
    "The new range includes port 22. This baseline limits inbound SSH to one private host. A VirtualNetwork source covers more than that host.",
  ),
  scenario(
    "Key Vault",
    "Migrate the app to role assignments",
    "key_vault",
    { ...vault, rbac_authorization_enabled: false },
    { rbac_authorization_enabled: true },
    Object.keys(vault),
    "The vault moves to Azure RBAC and keeps purge protection and private access. Check the required role assignments before switching models.",
  ),
  scenario(
    "Private subnet",
    "Update endpoint routing",
    "subnet",
    { ...subnet, private_endpoint_network_policies: "Enabled" },
    { private_endpoint_network_policies: "RouteTableEnabled" },
    Object.keys(subnet),
    "RouteTableEnabled keeps routing policies but drops NSG enforcement on private endpoints. Use Enabled to keep both controls.",
  ),
  scenario(
    "Linux VM",
    "Update the boot profile",
    "linux_virtual_machine",
    vm,
    { secure_boot_enabled: false },
    Object.keys(vm),
    "The virtual TPM stays enabled, but the proposed image loses secure boot. The two controls protect different parts of startup.",
  ),
  scenario(
    "Container Registry",
    "Change the network exception",
    "container_registry",
    { ...registry, network_rule_bypass_option: "AzureServices" },
    { network_rule_bypass_option: "None" },
    ["public_network_access_enabled", "network_rule_bypass_option", "admin_enabled"],
    "The change removes the trusted-service exception. Check that dependent jobs have the private network path they need.",
  ),
  scenario(
    "Key Vault",
    "Connect an external integration",
    "key_vault",
    vault,
    { public_network_access_enabled: true },
    Object.keys(vault),
    "Public network access violates the private-only baseline. Authentication and firewall rules still matter. This change alone does not mean secrets are publicly readable.",
  ),
  scenario(
    "Private subnet",
    "Add route policies to an endpoint subnet",
    "subnet",
    subnet,
    { private_endpoint_network_policies: "Enabled" },
    Object.keys(subnet),
    "Enabled retains network security group enforcement and adds route table policies. Default outbound access stays disabled.",
  ),
  scenario(
    "Network security rule",
    "Move SSH to a new admin host",
    "network_security_rule",
    ssh,
    { source_address_prefix: "172.19.8.16/32" },
    ["destination_port_range", "protocol", "source_address_prefix"],
    "The new source is a single private address. This rule checks its shape. Verify the owner, routing and VNet boundaries separately.",
  ),
  scenario(
    "Container Registry",
    "Simplify developer image pulls",
    "container_registry",
    registry,
    { anonymous_pull_enabled: true },
    ["public_network_access_enabled", "anonymous_pull_enabled", "admin_enabled"],
    "A private network does not establish caller identity. The baseline requires authentication for image pulls inside the network too.",
  ),
  scenario(
    "Private subnet",
    "Move to explicit outbound routing",
    "subnet",
    { ...subnet, default_outbound_access_enabled: true },
    { default_outbound_access_enabled: false },
    Object.keys(subnet),
    "The change removes implicit outbound access while retaining NSG enforcement. A private patching path is still needed.",
  ),
];

// A link reproduces five cases and their order, never the player's answers.
export function selectCases(seed) {
  if (!seed) return cases.slice(0, 5);
  let state = seed >>> 0;
  function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const shuffle = (xs) => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [xs[i], xs[j]] = [xs[j], xs[i]];
    }
    return xs;
  };
  const pass = shuffle(cases.filter((c) => c.result.verdict === "PASS"));
  const block = shuffle(cases.filter((c) => c.result.verdict === "BLOCK"));
  const take = random() < 0.5 ? 2 : 3;
  return shuffle([...pass.slice(0, take), ...block.slice(0, 5 - take)]);
}
