output "resource_group_name" {
  value = azurerm_resource_group.this.name
}

output "vnet_id" {
  value = module.network.vnet_id
}

output "subnet_cidrs" {
  value = module.network.subnet_cidrs
}

output "instances" {
  description = "Private network addresses and Microsoft Entra principal IDs, keyed by VM name."
  value = {
    for name, vm in module.vm : name => {
      id           = vm.id
      private_ip   = vm.private_ip
      principal_id = vm.principal_id
    }
  }
}

output "registry_login_server" {
  value = module.services.login_server
}

output "registry_data_hosts" {
  value = module.services.data_endpoint_host_names
}

output "vault_uri" {
  value = module.services.vault_uri
}

output "private_endpoint_ids" {
  value = module.private_link.endpoint_ids
}

output "private_dns_zone_ids" {
  value = module.private_link.zone_ids
}

output "private_link_checks" {
  description = "Service hosts and expected subnet ranges for scripts/verify_private_link.py."
  value = {
    registry = {
      cidr  = module.network.subnet_cidrs.registry
      login = module.services.login_server
      data  = module.services.data_endpoint_host_names
    }
    vault = {
      cidr = module.network.subnet_cidrs.vault
      host = trimsuffix(trimprefix(module.services.vault_uri, "https://"), "/")
    }
  }
}
