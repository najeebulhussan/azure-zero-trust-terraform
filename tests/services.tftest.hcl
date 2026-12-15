mock_provider "azurerm" {}

run "no_public_service_access" {
  command = plan
  module {
    source = "./modules/services"
  }
  variables {
    location            = "eastus2"
    resource_group_name = "rg-test"
    registry_name       = "acrtest12345678"
    vault_name          = "kv-test-12345678"
    tenant_id           = "22222222-2222-2222-2222-222222222222"
  }

  assert {
    condition = (
      azurerm_container_registry.this.sku == "Premium" &&
      azurerm_container_registry.this.data_endpoint_enabled &&
      !azurerm_container_registry.this.admin_enabled &&
      !azurerm_container_registry.this.anonymous_pull_enabled &&
      !azurerm_container_registry.this.public_network_access_enabled &&
      !azurerm_container_registry.this.export_policy_enabled &&
      !azurerm_container_registry.this.network_rule_bypass_for_tasks_enabled &&
      azurerm_container_registry.this.network_rule_bypass_option == "None" &&
      one(azurerm_container_registry.this.network_rule_set).default_action == "Deny" &&
      azurerm_container_registry.this.role_assignment_mode == "LegacyRegistryPermissions"
    )
    error_message = "ACR must use private data endpoints, registry RBAC and no public, anonymous, admin or bypass paths."
  }

  assert {
    condition = (
      !azurerm_key_vault.this.public_network_access_enabled &&
      azurerm_key_vault.this.rbac_authorization_enabled &&
      azurerm_key_vault.this.purge_protection_enabled &&
      azurerm_key_vault.this.soft_delete_retention_days == 90 &&
      one(azurerm_key_vault.this.network_acls).bypass == "None" &&
      one(azurerm_key_vault.this.network_acls).default_action == "Deny" &&
      !azurerm_key_vault.this.enabled_for_deployment &&
      !azurerm_key_vault.this.enabled_for_disk_encryption &&
      !azurerm_key_vault.this.enabled_for_template_deployment
    )
    error_message = "Key Vault must be private, use RBAC and preserve soft-deleted contents without bypasses."
  }
}
