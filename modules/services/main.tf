resource "azurerm_container_registry" "this" {
  name                = var.registry_name
  location            = var.location
  resource_group_name = var.resource_group_name
  sku                 = "Premium"
  tags                = var.tags

  admin_enabled                         = false
  anonymous_pull_enabled                = false
  public_network_access_enabled         = false
  network_rule_bypass_option            = "None"
  network_rule_bypass_for_tasks_enabled = false
  export_policy_enabled                 = false
  data_endpoint_enabled                 = true
  # AcrPull is a registry-wide role in this permission mode.
  role_assignment_mode = "LegacyRegistryPermissions"

  network_rule_set {
    default_action = "Deny"
  }
}

resource "azurerm_key_vault" "this" {
  name                = var.vault_name
  location            = var.location
  resource_group_name = var.resource_group_name
  tenant_id           = var.tenant_id
  sku_name            = "standard"
  tags                = var.tags

  public_network_access_enabled   = false
  rbac_authorization_enabled      = true
  purge_protection_enabled        = true
  soft_delete_retention_days      = 90
  enabled_for_deployment          = false
  enabled_for_disk_encryption     = false
  enabled_for_template_deployment = false

  network_acls {
    default_action = "Deny"
    bypass         = "None"
  }
}
