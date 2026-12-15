locals {
  # Give each endpoint its own subnet. ACR needs addresses for login and data.
  prefix = tonumber(split("/", var.vnet_cidr)[1])
  subnets = {
    workload = cidrsubnet(var.vnet_cidr, 24 - local.prefix, 0)
    registry = cidrsubnet(var.vnet_cidr, 28 - local.prefix, 16)
    vault    = cidrsubnet(var.vnet_cidr, 28 - local.prefix, 17)
  }
  endpoints = { for name, cidr in local.subnets : name => cidr if name != "workload" }
}

resource "azurerm_virtual_network" "this" {
  name                = "vnet-${var.name}"
  resource_group_name = var.resource_group_name
  location            = var.location
  address_space       = [var.vnet_cidr]
  tags                = var.tags
}

resource "azurerm_network_security_group" "this" {
  for_each = local.subnets

  name                = "nsg-${var.name}-${each.key}"
  location            = var.location
  resource_group_name = var.resource_group_name
  tags                = var.tags

  # Inline rules are installed before the NSG can be associated with a subnet.
  dynamic "security_rule" {
    for_each = each.key == "workload" && var.ssh_source_ipv4 != null ? [var.ssh_source_ipv4] : []
    content {
      name                       = "allow-management-ssh"
      priority                   = 100
      direction                  = "Inbound"
      access                     = "Allow"
      protocol                   = "Tcp"
      source_port_range          = "*"
      destination_port_range     = "22"
      source_address_prefix      = "${security_rule.value}/32"
      destination_address_prefix = local.subnets.workload
    }
  }

  # Match the same narrow flow on both sides of each Private Link connection.
  dynamic "security_rule" {
    for_each = each.key == "workload" ? local.endpoints : { (each.key) = each.value }
    content {
      name                       = "allow-${security_rule.key}-https"
      priority                   = security_rule.key == "registry" ? 200 : 210
      direction                  = each.key == "workload" ? "Outbound" : "Inbound"
      access                     = "Allow"
      protocol                   = "Tcp"
      source_port_range          = "*"
      destination_port_range     = "443"
      source_address_prefix      = local.subnets.workload
      destination_address_prefix = security_rule.value
    }
  }

  # Take precedence over Azure's built-in AllowVnet* and AllowInternetOutBound.
  dynamic "security_rule" {
    for_each = toset(["Inbound", "Outbound"])
    content {
      name                       = "deny-all-${lower(security_rule.value)}"
      priority                   = 4096
      direction                  = security_rule.value
      access                     = "Deny"
      protocol                   = "*"
      source_port_range          = "*"
      destination_port_range     = "*"
      source_address_prefix      = "*"
      destination_address_prefix = "*"
    }
  }
}

resource "azurerm_subnet" "this" {
  for_each = local.subnets

  name                              = "snet-${each.key}"
  resource_group_name               = var.resource_group_name
  virtual_network_name              = azurerm_virtual_network.this.name
  address_prefixes                  = [each.value]
  default_outbound_access_enabled   = false
  private_endpoint_network_policies = "NetworkSecurityGroupEnabled"
}

resource "azurerm_subnet_network_security_group_association" "this" {
  for_each = local.subnets

  subnet_id                 = azurerm_subnet.this[each.key].id
  network_security_group_id = azurerm_network_security_group.this[each.key].id
}
