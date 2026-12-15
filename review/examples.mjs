// Synthetic excerpts used by the demo, the CLI and the CI integration tests.
import { comparePlans } from "./diff.mjs";

function resource(type, name, after) {
  type = "azurerm_" + type;
  return {
    address: "module.demo." + type + "." + name,
    type,
    mode: "managed",
    change: { actions: ["create"], before: null, after, after_unknown: {} },
  };
}

export function examplePlans() {
  const baseline = {
    format_version: "1.2",
    complete: true,
    resource_changes: [
      resource("container_registry", "images", {
        public_network_access_enabled: false,
        admin_enabled: false,
        anonymous_pull_enabled: false,
        network_rule_bypass_option: "None",
      }),
      resource("key_vault", "app", {
        public_network_access_enabled: false,
        rbac_authorization_enabled: false,
        purge_protection_enabled: true,
      }),
      resource("linux_virtual_machine", "worker", {
        disable_password_authentication: true,
        secure_boot_enabled: false,
        vtpm_enabled: true,
      }),
      resource("subnet", "workload", {
        default_outbound_access_enabled: true,
        private_endpoint_network_policies: "NetworkSecurityGroupEnabled",
      }),
      resource("network_security_rule", "management", {
        direction: "Inbound",
        access: "Allow",
        protocol: "Tcp",
        destination_port_range: "22",
        source_address_prefix: "10.20.1.15/32",
      }),
      resource("virtual_network", "private", {}),
    ],
  };
  const mixed = structuredClone(baseline);
  const [registry, vault, vm, subnet, ssh, vnet] = mixed.resource_changes;
  registry.change.after.admin_enabled = true;
  vault.change.after.rbac_authorization_enabled = true;
  vm.change.after.secure_boot_enabled = true;
  ssh.change.after.source_address_prefix = "VirtualNetwork";
  // Reorder resources and simulate a Terraform moved block.
  subnet.previous_address = subnet.address;
  subnet.address = "module.vnet.azurerm_subnet.workload";
  mixed.resource_changes = [subnet, registry, vm, ssh, vault, vnet];
  const clean = structuredClone(mixed);
  clean.resource_changes[0].change.after.default_outbound_access_enabled = false;
  clean.resource_changes[1].change.after.admin_enabled = false;
  clean.resource_changes[3].change.after.source_address_prefix = "10.20.1.15/32";
  const pending = structuredClone(clean);
  pending.resource_changes[2].change.after_unknown.secure_boot_enabled = true;
  delete pending.resource_changes[2].change.after.secure_boot_enabled;
  pending.resource_changes.splice(4, 1);
  return { baseline, mixed, clean, pending };
}

export function demos() {
  const { baseline, mixed, clean, pending } = examplePlans();
  return [mixed, clean, pending].map((plan) => comparePlans(baseline, plan));
}
