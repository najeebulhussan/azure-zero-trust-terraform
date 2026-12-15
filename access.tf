resource "azurerm_role_assignment" "pull" {
  for_each = { for key, vm in var.instances : key => vm if vm.acr_pull }

  scope                = module.services.registry_id
  role_definition_name = "AcrPull"
  principal_id         = module.vm[each.key].principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "secrets" {
  for_each = { for key, vm in var.instances : key => vm if vm.read_vault_secrets }

  scope                = module.services.vault_id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = module.vm[each.key].principal_id
  principal_type       = "ServicePrincipal"
}
