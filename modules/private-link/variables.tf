variable "name" {
  type = string
}

variable "resource_group_name" {
  type = string
}

variable "location" {
  type = string
}

variable "vnet_id" {
  type = string
}

variable "subnet_ids" {
  description = "Dedicated, NSG-protected endpoint subnets."
  type = object({
    registry = string
    vault    = string
  })
}

variable "registry_id" {
  type = string
}

variable "vault_id" {
  type = string
}

variable "tags" {
  type    = map(string)
  default = {}
}
