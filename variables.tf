variable "name" {
  description = "Deployment identifier. Use a different value for each environment in a subscription."
  type        = string
  default     = "ztlab"
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9]{2,11}$", var.name))
    error_message = "Use 3 to 12 lowercase letters or digits starting with a letter."
  }
}

variable "location" {
  description = "Azure public cloud region with capacity for the requested VM sizes."
  type        = string
  default     = "eastus2"
  nullable    = false
}

variable "vnet_cidr" {
  description = "Canonical private IPv4 network, /16 through /23. Reserve the range before peering."
  type        = string
  default     = "10.42.0.0/16"
  nullable    = false
}

variable "ssh_public_key" {
  description = "Contents of one OpenSSH Ed25519 or RSA public key for the local administrator."
  type        = string
  nullable    = false
}

variable "ssh_source_ipv4" {
  description = "Optional single private IPv4 outside this VNet, reachable via existing private routing. Null closes SSH."
  type        = string
  default     = null
}

variable "instances" {
  description = "VMs keyed by stable names. Each optional read grant covers the entire target service."
  type = map(object({
    size               = optional(string, "Standard_D2s_v5")
    acr_pull           = optional(bool, false)
    read_vault_secrets = optional(bool, false)
  }))
  default  = { app = {} }
  nullable = false

  validation {
    condition = length(var.instances) >= 1 && length(var.instances) <= 251 && alltrue([
      for key, vm in var.instances : can(regex("^[a-z][a-z0-9]{0,19}$", key)) &&
      try(length(trimspace(vm.size)) > 0, false)
    ])
    error_message = "Supply 1–251 VMs with nonempty sizes and 1–20 character lowercase alphanumeric names starting with a letter."
  }
}

variable "image_version" {
  description = "Ubuntu 24.04 LTS Marketplace image version. Use a tested numeric version for reproducible deployments."
  type        = string
  default     = "latest"
  nullable    = false
}

variable "tags" {
  description = "Non-sensitive tags for resources that support them."
  type        = map(string)
  default     = {}
  nullable    = false
}
