mock_provider "azurerm" {}

run "bind_endpoints_and_zones" {
  # Apply only against the mock to compare the IDs connected by the module.
  command = apply
  module {
    source = "./modules/private-link"
  }
  variables {
    name                = "test"
    location            = "eastus2"
    resource_group_name = "rg-test"
    vnet_id             = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.Network/virtualNetworks/vnet-test"
    registry_id         = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.ContainerRegistry/registries/acrtest"
    vault_id            = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.KeyVault/vaults/kv-test"
    subnet_ids = {
      registry = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.Network/virtualNetworks/vnet-test/subnets/snet-registry"
      vault    = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.Network/virtualNetworks/vnet-test/subnets/snet-vault"
    }
  }

  # AzureRM validates resource IDs even when the provider is mocked.
  override_resource {
    target = azurerm_private_dns_zone.this["registry"]
    values = {
      id = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.Network/privateDnsZones/privatelink.azurecr.io"
    }
  }

  override_resource {
    target = azurerm_private_dns_zone.this["vault"]
    values = {
      id = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.Network/privateDnsZones/privatelink.vaultcore.azure.net"
    }
  }

  assert {
    condition = (
      azurerm_private_dns_zone.this["registry"].name == "privatelink.azurecr.io" &&
      azurerm_private_dns_zone.this["vault"].name == "privatelink.vaultcore.azure.net" &&
      alltrue([for key in ["registry", "vault"] :
        azurerm_private_dns_zone_virtual_network_link.this[key].private_dns_zone_id == azurerm_private_dns_zone.this[key].id &&
        azurerm_private_dns_zone_virtual_network_link.this[key].virtual_network_id == var.vnet_id &&
        !azurerm_private_dns_zone_virtual_network_link.this[key].registration_enabled &&
        azurerm_private_dns_zone_virtual_network_link.this[key].resolution_policy == "Default"
      ])
    )
    error_message = "Each service needs a dedicated Azure private zone linked to the workload VNet."
  }

  assert {
    condition = alltrue([for key in ["registry", "vault"] :
      azurerm_private_endpoint.this[key].subnet_id == var.subnet_ids[key] &&
      one(azurerm_private_endpoint.this[key].private_service_connection).private_connection_resource_id == (key == "registry" ? var.registry_id : var.vault_id) &&
      one(one(azurerm_private_endpoint.this[key].private_service_connection).subresource_names) == key &&
      !one(azurerm_private_endpoint.this[key].private_service_connection).is_manual_connection &&
      one(one(azurerm_private_endpoint.this[key].private_dns_zone_group).private_dns_zone_ids) == azurerm_private_dns_zone.this[key].id
    ])
    error_message = "Endpoints must connect the right subnet, service, subresource and DNS zone."
  }
}
