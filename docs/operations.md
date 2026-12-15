# Deployment and operations

## Before you plan

1. Use an Azure public cloud subscription. Confirm that `Microsoft.Network`, `Microsoft.Compute`, `Microsoft.ContainerRegistry` and `Microsoft.KeyVault` are registered. This configuration leaves subscription-wide provider registration to your Azure administrator.
2. Use a deployment identity allowed to create the resource group and its resources, link private DNS zones and approve both private endpoint connections. Optional VM grants also require `Microsoft.Authorization/roleAssignments/write` and the corresponding delete permission for cleanup. Avoid subscription-wide Owner access for routine deployments.
3. Confirm regional quota, a Trusted Launch compatible x64 size and Ubuntu image availability. Review the [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/). The smallest configuration includes one running VM and a Premium registry.
4. Choose state storage. Terraform defaults to local state. For shared deployments, configure a separately provisioned [Azure Storage backend](https://developer.hashicorp.com/terraform/language/backend/azurerm) with Entra authentication, restricted network access, locking and recovery. Keep credentials out of backend arguments and source files. Reinitialize Terraform after changing the backend.
5. Reserve a private VNet range and choose how administrators will reach it. A public SSH key is required to create the VM even when SSH traffic is blocked. Never pass the private key to Terraform.

An authenticated operator can inspect registration status in Bash.

```bash
az account show --query '{name:name,subscription:id,tenant:tenantId}' -o table
for rp in Microsoft.Network Microsoft.Compute Microsoft.ContainerRegistry Microsoft.KeyVault; do
  az provider show --namespace "$rp" --query '[namespace,registrationState]' -o tsv
done
```

### Windows PowerShell

From the cloned repository, use a new working directory for each independent state. In a fresh checkout, create a public/private key pair with `ssh-keygen -t ed25519` only if you need a new key. Keep your existing keys intact.

```powershell
az login
az account set --subscription "<subscription-id>"
$env:ARM_SUBSCRIPTION_ID = az account show --query id -o tsv
$env:TF_VAR_ssh_public_key = (Get-Content -Raw "$HOME\.ssh\id_ed25519.pub").Trim()
Copy-Item terraform.tfvars.example terraform.tfvars
notepad terraform.tfvars
terraform init -lockfile=readonly
terraform plan -out=review.tfplan
terraform show review.tfplan
```

Review all changes and costs before running `terraform apply review.tfplan`. For Bash, see the [quick start](../README.md#plan-a-deployment).

## Deployment inputs

| Input | Default | What to choose |
| --- | --- | --- |
| `name` | `ztlab` | 3–12 lowercase letters and digits, starting with a letter. A hash of subscription ID and name supplies a stable eight-character suffix for the registry and vault. Change the name if either global name is unavailable. |
| `location` | `eastus2` | Azure public cloud region for the stack |
| `vnet_cidr` | `10.42.0.0/16` | Canonical RFC 1918 IPv4 network from /16 to /23 |
| `ssh_public_key` | Required | Contents of one Ed25519 or RSA 2048-bit or larger OpenSSH public key. The same key is used across this deployment. |
| `ssh_source_ipv4` | `null` | One bare private IPv4 address outside the VNet, such as `10.99.0.5`. The module appends /32. |
| `instances` | `{ app = {} }` | Map of 1–251 VM names. Use 1–20 lowercase alphanumeric characters starting with a letter. Each entry accepts `size`, `acr_pull` and `read_vault_secrets`. |
| `image_version` | `latest` | Pin a tested three-part Ubuntu 24.04 image version for repeatable replacement. Existing VMs do not automatically receive newer images. |
| `tags` | `{}` | Non-sensitive metadata. The root sets `managed_by` and `deployment`. |

Each VM defaults to `Standard_D2s_v5` with a Standard SSD OS disk. Both data roles default to false. The /24 supports up to 251 private NIC addresses before other consumers. Subscription and regional limits can be lower.

## Security boundaries

**Administration.** No VPN, peering, Bastion, public SSH or internet gateway is created. To allow SSH, provide a routed management host outside this VNet, set `ssh_source_ipv4` to the source address Azure actually sees, and review the new rule. It permits TCP 22 from that /32 to all VMs in the workload subnet. Remove the setting after maintenance. Close active sessions separately because NSGs are stateful. The local administrator is `ztoperator`.

**Network.** The first /24 contains workloads. The next two /28 blocks are reserved exclusively for ACR and Key Vault private endpoints. The allowed destinations are whole endpoint subnets, so keep unrelated NICs out of both. The registry uses separate private addresses for login and regional data. Azure manages DNS records through the endpoint zone groups. A custom DNS design must forward the relevant names to a resolver that can see these zones.

**Platform traffic.** Explicit deny rules override the usual VNet and Internet allows. Azure handles [platform DNS and agent traffic](https://learn.microsoft.com/azure/virtual-network/what-is-ip-address-168-63-129-16) and [instance metadata](https://learn.microsoft.com/azure/virtual-machines/instance-metadata-service) specially. Applications on the VM may be able to request tokens for its identity. Isolate mutually untrusted applications and account for DNS-based exfiltration risk.

**Service authorization.** Network reachability alone grants no image or secret access. `AcrPull` uses ACR registry-level RBAC. `Key Vault Secrets User` includes secret values across this vault. Check inherited subscription and resource group roles independently. Keep unrelated workloads in separate security boundaries. Secrets, images and operator data permissions are outside this stack.

**Maintenance.** The VMs cannot directly reach public package repositories. Before production use, supply a controlled patch path such as a private mirror with narrowly scoped NSG rules or regularly replace VMs from a patched image. Define monitoring, backup, incident response, administrative identity controls and availability requirements for your environment.

## Verify Private Link

On the operator machine, inspect the resource IDs, addresses and connection state.

```bash
terraform output instances
terraform output subnet_cidrs
az network private-endpoint list \
  --resource-group "$(terraform output -raw resource_group_name)" \
  --query '[].{Endpoint:name,State:privateLinkServiceConnections[0].privateLinkServiceConnectionState.status}' \
  --output table
```

Both connections should show `Approved`. Test DNS and TLS **from a workload VM**, using an authorized private management path. For example, from a routed Bash host with the SSH key loaded, use the private IP reported by Terraform after verifying the host fingerprint.

```bash
vm="ztoperator@<vm-private-ip>"
scp scripts/verify_private_link.py "$vm:verify_private_link.py"
terraform output -json private_link_checks | ssh "$vm" 'python3 verify_private_link.py'
```

The [checker](../scripts/verify_private_link.py) verifies the registry login host, all reported registry data hosts and the vault hostname. It rejects missing or mixed DNS answers and addresses outside the expected subnet before connecting. It checks TLS certificates against the original service names. Only the named Terraform output goes to the VM. No Azure credential or secret is needed.

A successful check confirms DNS and TLS reachability. Test authorization separately using an approved sample image or disposable test secret. Confirm denied access from identities with neither grant. Never print tokens or secret values in CI logs.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| SSH times out | Default behavior. Confirm the routed private path, effective /32 source, NSG and key. |
| DNS returns a public or unrelated address | Inspect the VNet links and zone groups for `privatelink.azurecr.io` and `privatelink.vaultcore.azure.net`. Check custom resolver forwarding. |
| Registry login succeeds but a pull fails | Check regional data DNS and TLS, the image reference and the VM's `AcrPull` grant. |
| Key Vault returns 403 | Check endpoint approval, DNS resolution, identity, inherited permissions and role propagation. |
| A name is unavailable | A protected deleted vault or another Azure customer may hold it. Use a new deployment name for a new stack. |
| Role creation is denied | Ask the Azure administrator to check delegated role assignment rights at the target resource. |

## Remove the deployment

Back up data you intend to keep. With the original state and inputs, inspect a destruction plan. This deletes the VMs, disks, registry and associated resources.

```bash
terraform plan -destroy -out=remove.tfplan
terraform show remove.tfplan
```

Only after verifying the subscription, resource list and backups, run `terraform apply remove.tfplan`. The provider refuses to delete resource groups that still contain unmanaged resources. Key Vault purge protection and 90-day retention remain in effect. Automatic purge and automatic recovery are disabled in this configuration. For a mistaken deletion, follow Microsoft's [vault recovery procedure](https://learn.microsoft.com/azure/key-vault/general/key-vault-recovery) and reconcile state before redeployment.

## References

- [Private endpoint network policies](https://learn.microsoft.com/azure/private-link/disable-private-endpoint-network-policy)
- [Azure Container Registry Private Link](https://learn.microsoft.com/azure/container-registry/container-registry-private-endpoints)
- [Key Vault Private Link](https://learn.microsoft.com/azure/key-vault/general/private-link-service)
- [Key Vault soft delete and purge protection](https://learn.microsoft.com/azure/key-vault/general/soft-delete-overview)
- [Terraform provider mocking](https://developer.hashicorp.com/terraform/language/tests/mocking)
