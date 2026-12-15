mock_provider "azurerm" {}

variables {
  name                = "test-app"
  location            = "eastus2"
  resource_group_name = "rg-test"
  subnet_id           = "/subscriptions/11111111-1111-1111-1111-111111111111/resourceGroups/rg-test/providers/Microsoft.Network/virtualNetworks/vnet-test/subnets/snet-workload"
  ssh_public_key      = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEmYZW9ITbsZRYFg9KSI+jCEmLxj/eagPz3/lqQG6B1x test-only"
}

run "hardened_linux" {
  command = plan
  module {
    source = "./modules/linux-vm"
  }

  assert {
    condition = (
      !azurerm_network_interface.this.ip_forwarding_enabled &&
      one(azurerm_network_interface.this.ip_configuration).subnet_id == var.subnet_id &&
      coalesce(one(azurerm_network_interface.this.ip_configuration).public_ip_address_id, "absent") == "absent" &&
      length(azurerm_linux_virtual_machine.this.network_interface_ids) == 1
    )
    error_message = "Only one private workload NIC is permitted."
  }
  assert {
    condition = (
      azurerm_linux_virtual_machine.this.disable_password_authentication &&
      one(azurerm_linux_virtual_machine.this.admin_ssh_key).public_key == var.ssh_public_key &&
      azurerm_linux_virtual_machine.this.secure_boot_enabled &&
      azurerm_linux_virtual_machine.this.vtpm_enabled &&
      one(azurerm_linux_virtual_machine.this.identity).type == "SystemAssigned"
    )
    error_message = "VMs must use SSH keys, secure boot, vTPM and individual system-assigned identities."
  }
}

run "reject_path_instead_of_public_key" {
  command = plan
  module {
    source = "./modules/linux-vm"
  }
  variables {
    ssh_public_key = "/home/user/.ssh/id_ed25519"
  }
  expect_failures = [var.ssh_public_key]
}

run "reject_multiple_keys" {
  command = plan
  module {
    source = "./modules/linux-vm"
  }
  variables {
    ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEmYZW9ITbsZRYFg9KSI+jCEmLxj/eagPz3/lqQG6B1x test-only\nssh-rsa unexpected"
  }
  expect_failures = [var.ssh_public_key]
}
