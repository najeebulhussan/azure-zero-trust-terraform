variable "name" {
  type = string
}

variable "resource_group_name" {
  type = string
}

variable "location" {
  type = string
}

variable "subnet_id" {
  type = string
}

variable "size" {
  type     = string
  default  = "Standard_D2s_v5"
  nullable = false
}

variable "image_version" {
  description = "Ubuntu Marketplace image version. Pin a numeric release for repeatable builds."
  type        = string
  default     = "latest"
  nullable    = false
  validation {
    condition     = can(regex("^(latest|[0-9]+\\.[0-9]+\\.[0-9]+)$", var.image_version))
    error_message = "Use latest or a three-part Marketplace version."
  }
}

variable "ssh_public_key" {
  description = "One OpenSSH public key. Private key material must stay outside Terraform."
  type        = string
  nullable    = false
  validation {
    condition     = can(regex("^ssh-(ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI[A-Za-z0-9+/]{43}|rsa AAAAB3NzaC1yc2E[A-Za-z0-9+/]{350,}={0,2})([ \\t]+[^\\r\\n]*)?$", trimspace(var.ssh_public_key)))
    error_message = "Pass one OpenSSH Ed25519 or RSA (at least 2048-bit) public key, not a file path or a private key."
  }
}

variable "tags" {
  type    = map(string)
  default = {}
}
