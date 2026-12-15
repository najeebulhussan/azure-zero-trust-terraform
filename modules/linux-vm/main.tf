resource "azurerm_network_interface" "this" {
  name                  = "nic-${var.name}"
  location              = var.location
  resource_group_name   = var.resource_group_name
  ip_forwarding_enabled = false
  tags                  = var.tags

  ip_configuration {
    name                          = "private"
    subnet_id                     = var.subnet_id
    private_ip_address_allocation = "Dynamic"
  }
}

resource "azurerm_linux_virtual_machine" "this" {
  name                = "vm-${var.name}"
  resource_group_name = var.resource_group_name
  location            = var.location
  size                = var.size
  tags                = var.tags

  network_interface_ids           = [azurerm_network_interface.this.id]
  admin_username                  = "ztoperator"
  disable_password_authentication = true
  secure_boot_enabled             = true
  vtpm_enabled                    = true

  admin_ssh_key {
    username   = "ztoperator"
    public_key = trimspace(var.ssh_public_key)
  }

  identity {
    type = "SystemAssigned"
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "StandardSSD_LRS"
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = var.image_version
  }
}
