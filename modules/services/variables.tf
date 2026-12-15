variable "resource_group_name" {
  type = string
}

variable "location" {
  type = string
}

variable "registry_name" {
  description = "Globally unique ACR name."
  type        = string
}

variable "vault_name" {
  description = "Globally unique Key Vault name."
  type        = string
}

variable "tenant_id" {
  description = "Microsoft Entra tenant for Key Vault."
  type        = string
}

variable "tags" {
  type    = map(string)
  default = {}
}
