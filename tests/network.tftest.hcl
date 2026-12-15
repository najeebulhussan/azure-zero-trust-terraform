mock_provider "azurerm" {}

variables {
  name                = "networktest"
  location            = "eastus2"
  resource_group_name = "rg-test"
  vnet_cidr           = "10.42.0.0/16"
}

run "deny_by_default" {
  command = plan
  module {
    source = "./modules/network"
  }

  assert {
    condition = (
      keys(azurerm_subnet.this) == ["registry", "vault", "workload"] &&
      keys(azurerm_subnet_network_security_group_association.this) == keys(azurerm_subnet.this) &&
      keys(azurerm_network_security_group.this) == keys(azurerm_subnet.this) &&
      alltrue([for s in azurerm_subnet.this :
        !s.default_outbound_access_enabled && s.private_endpoint_network_policies == "NetworkSecurityGroupEnabled"
      ])
    )
    error_message = "Every subnet must disable implicit egress and enforce its own NSG, including private endpoints."
  }

  assert {
    condition = alltrue([for nsg in azurerm_network_security_group.this :
      toset([for r in nsg.security_rule : r.direction if
        r.access == "Deny" && r.priority == 4096 && r.protocol == "*" &&
        r.source_port_range == "*" && r.destination_port_range == "*" &&
        r.source_address_prefix == "*" && r.destination_address_prefix == "*"
      ]) == toset(["Inbound", "Outbound"])
    ])
    error_message = "Both catch-all denials must precede Azure's default allows."
  }

  assert {
    condition = (
      length(azurerm_network_security_group.this["workload"].security_rule) == 4 &&
      toset([for r in azurerm_network_security_group.this["workload"].security_rule : r.destination_address_prefix if
        r.direction == "Outbound" && r.access == "Allow" && r.protocol == "Tcp" &&
        r.source_address_prefix == "10.42.0.0/24" && r.destination_port_range == "443"
      ]) == toset(["10.42.1.0/28", "10.42.1.16/28"])
    )
    error_message = "Workloads must have only HTTPS to the endpoint subnets, with no inbound allows."
  }

  assert {
    condition = alltrue([for key in ["registry", "vault"] :
      length(azurerm_network_security_group.this[key].security_rule) == 3 &&
      length([for r in azurerm_network_security_group.this[key].security_rule : r if
        r.direction == "Inbound" && r.access == "Allow" && r.protocol == "Tcp" &&
        r.destination_port_range == "443" && r.source_address_prefix == "10.42.0.0/24" &&
        r.destination_address_prefix == output.subnet_cidrs[key]
      ]) == 1
    ])
    error_message = "Only HTTPS from workloads may reach the matching endpoint subnet."
  }
}

run "private_admin_and_smallest_network" {
  command = plan
  module {
    source = "./modules/network"
  }
  variables {
    vnet_cidr       = "192.168.10.0/23"
    ssh_source_ipv4 = "172.16.10.4"
  }

  assert {
    condition = (
      output.subnet_cidrs.workload == "192.168.10.0/24" &&
      output.subnet_cidrs.registry == "192.168.11.0/28" &&
      output.subnet_cidrs.vault == "192.168.11.16/28" &&
      length(azurerm_network_security_group.this["workload"].security_rule) == 5 &&
      length([for r in azurerm_network_security_group.this["workload"].security_rule : r if
        r.direction == "Inbound" && r.access == "Allow" && r.protocol == "Tcp" &&
        r.destination_port_range == "22" && r.source_address_prefix == "172.16.10.4/32" &&
        r.destination_address_prefix == "192.168.10.0/24"
      ]) == 1
    )
    error_message = "SSH must only be open to one private address and the subnets must still fit in a /23."
  }
}

run "reject_public_ssh" {
  command = plan
  module {
    source = "./modules/network"
  }
  variables {
    ssh_source_ipv4 = "203.0.113.50"
  }
  expect_failures = [var.ssh_source_ipv4]
}

run "reject_wildcard_ssh" {
  command = plan
  module {
    source = "./modules/network"
  }
  variables {
    ssh_source_ipv4 = "0.0.0.0/0"
  }
  expect_failures = [var.ssh_source_ipv4]
}

run "reject_lateral_ssh" {
  command = plan
  module {
    source = "./modules/network"
  }
  variables {
    ssh_source_ipv4 = "10.42.0.8"
  }
  expect_failures = [var.ssh_source_ipv4]
}

run "reject_public_vnet" {
  command = plan
  module {
    source = "./modules/network"
  }
  variables {
    vnet_cidr = "8.8.0.0/16"
  }
  expect_failures = [var.vnet_cidr]
}

run "reject_misaligned_network" {
  command = plan
  module {
    source = "./modules/network"
  }
  variables {
    vnet_cidr = "10.42.1.0/16"
  }
  expect_failures = [var.vnet_cidr]
}

run "reject_too_small_network" {
  command = plan
  module {
    source = "./modules/network"
  }
  variables {
    vnet_cidr = "10.42.0.0/24"
  }
  expect_failures = [var.vnet_cidr]
}
