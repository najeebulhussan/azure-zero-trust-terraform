mock_provider "azurerm" {
  mock_data "azurerm_client_config" {
    defaults = {
      subscription_id = "11111111-1111-1111-1111-111111111111"
      tenant_id       = "22222222-2222-2222-2222-222222222222"
    }
  }
}

variables {
  ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEmYZW9ITbsZRYFg9KSI+jCEmLxj/eagPz3/lqQG6B1x test-only"
}

run "private_by_default" {
  command = plan

  assert {
    condition = (
      keys(module.vm) == ["app"] &&
      length(azurerm_role_assignment.pull) == 0 &&
      length(azurerm_role_assignment.secrets) == 0
    )
    error_message = "The default VM must have no assigned data-plane roles."
  }

  assert {
    condition = (
      output.subnet_cidrs.workload == "10.42.0.0/24" &&
      output.subnet_cidrs.registry == "10.42.1.0/28" &&
      output.subnet_cidrs.vault == "10.42.1.16/28" &&
      keys(output.private_endpoint_ids) == ["registry", "vault"] &&
      keys(output.private_dns_zone_ids) == ["registry", "vault"]
    )
    error_message = "Both private services require separate subnets, endpoints and DNS zones."
  }
}

run "grants_are_per_identity" {
  command = plan
  variables {
    instances = {
      worker = { acr_pull = true }
      reader = { read_vault_secrets = true }
      app    = {}
    }
  }

  assert {
    condition = (
      length(module.vm) == 3 &&
      keys(azurerm_role_assignment.pull) == ["worker"] &&
      keys(azurerm_role_assignment.secrets) == ["reader"] &&
      azurerm_role_assignment.pull["worker"].role_definition_name == "AcrPull" &&
      azurerm_role_assignment.secrets["reader"].role_definition_name == "Key Vault Secrets User"
    )
    error_message = "Only the specified VM may receive each read role."
  }
}

run "reject_empty_fleet" {
  command = plan
  variables {
    instances = {}
  }
  expect_failures = [var.instances]
}

run "reject_unsafe_name" {
  command = plan
  variables {
    name = "bad-name!"
  }
  expect_failures = [var.name]
}
