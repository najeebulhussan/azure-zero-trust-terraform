variable "name" {
  description = "Prefix for network resources."
  type        = string
}

variable "location" {
  type = string
}

variable "resource_group_name" {
  type = string
}

variable "vnet_cidr" {
  description = "Canonical RFC 1918 IPv4 network, /16 through /23."
  type        = string
  nullable    = false

  validation {
    condition = try(
      can(regex("^(10\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|192\\.168\\.)", var.vnet_cidr)) &&
      can(cidrnetmask(var.vnet_cidr)) &&
      can(regex("/(1[6-9]|2[0-3])$", var.vnet_cidr)) &&
      cidrhost(var.vnet_cidr, 0) == split("/", var.vnet_cidr)[0],
      false
    )
    error_message = "Use a canonical private IPv4 network from /16 through /23, for example 10.42.0.0/16."
  }
}

variable "ssh_source_ipv4" {
  description = "Optional private management host outside this VNet. Bare IPv4 only."
  type        = string
  default     = null

  validation {
    condition = var.ssh_source_ipv4 == null ? true : try(
      can(regex("^(10\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|192\\.168\\.)", var.ssh_source_ipv4)) &&
      cidrhost("${var.ssh_source_ipv4}/32", 0) == var.ssh_source_ipv4 &&
      cidrhost("${var.ssh_source_ipv4}/${split("/", var.vnet_cidr)[1]}", 0) != cidrhost(var.vnet_cidr, 0),
      false
    )
    error_message = "SSH requires one private IPv4 address outside the workload VNet, without a CIDR suffix."
  }
}

variable "tags" {
  type    = map(string)
  default = {}
}
