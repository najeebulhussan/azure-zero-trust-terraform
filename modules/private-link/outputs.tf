output "endpoint_ids" {
  value = { for name, endpoint in azurerm_private_endpoint.this : name => endpoint.id }
}

output "zone_ids" {
  value = { for name, zone in azurerm_private_dns_zone.this : name => zone.id }
}
