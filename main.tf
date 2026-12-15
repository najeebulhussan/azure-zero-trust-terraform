locals {
  # Stable across plans, including a fresh checkout with the same subscription and name.
  suffix = substr(sha256("${data.azurerm_client_config.current.subscription_id}/${var.name}"), 0, 8)
  tags   = merge(var.tags, { managed_by = "terraform", deployment = var.name })
}

resource "azurerm_resource_group" "this" {
  name     = "rg-${var.name}"
  location = var.location
  tags     = local.tags
}

module "network" {
  source = "./modules/network"

  name                = var.name
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  vnet_cidr           = var.vnet_cidr
  ssh_source_ipv4     = var.ssh_source_ipv4
  tags                = local.tags
}

module "services" {
  source = "./modules/services"

  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tenant_id           = data.azurerm_client_config.current.tenant_id
  registry_name       = "acr${var.name}${local.suffix}"
  vault_name          = "kv-${var.name}-${local.suffix}"
  tags                = local.tags
}

module "private_link" {
  source = "./modules/private-link"

  name                = var.name
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  vnet_id             = module.network.vnet_id
  subnet_ids          = module.network.subnet_ids
  registry_id         = module.services.registry_id
  vault_id            = module.services.vault_id
  tags                = local.tags
}

module "vm" {
  for_each = var.instances
  source   = "./modules/linux-vm"

  name                = "${var.name}-${each.key}"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  subnet_id           = module.network.subnet_ids.workload
  size                = each.value.size
  image_version       = var.image_version
  ssh_public_key      = var.ssh_public_key
  tags                = local.tags
}
