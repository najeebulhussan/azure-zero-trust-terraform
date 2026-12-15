# Azure Zero Trust Terraform

[![Terraform checks](https://github.com/najeebulhussan/azure-zero-trust-terraform/actions/workflows/terraform.yml/badge.svg?branch=main)](https://github.com/najeebulhussan/azure-zero-trust-terraform/actions/workflows/terraform.yml) [![MIT license](https://img.shields.io/badge/license-MIT-57dfb7)](LICENSE)

**Would you approve this Terraform change?** Play five quick rounds, compare your calls with the project’s security rules and send a teammate the same challenge. No sign-in, data upload or Azure subscription needed.

[![Play Apply or Block? Five Azure Terraform decisions](docs/preview.png)](https://najeebulhussan.github.io/azure-zero-trust-terraform/)

**[Play Apply or Block?](https://najeebulhussan.github.io/azure-zero-trust-terraform/)** · [Use the GitHub Action](review/README.md#use-in-github-actions) · [Review a plan locally](review/) · [Deploy the modules](#plan-a-deployment) · [Verify Private Link](docs/operations.md#verify-private-link)

## Try the same checks in your terminal

Node.js 20+ is enough for the reviewer. The sample intentionally blocks a change that would enable a shared registry administrator. Expect exit code 2.

```bash
git clone https://github.com/najeebulhussan/azure-zero-trust-terraform.git
cd azure-zero-trust-terraform
node review/sample.mjs block | node review/cli.mjs
```

For a saved plan, pipe Terraform’s output straight to the local reviewer. Plan JSON can contain secrets. Keep it off public sites and out of logs.

```bash
terraform show -json review.tfplan | node review/cli.mjs --markdown
```

The reviewer checks **14 controls** across six Azure resource types. It reports new failures, existing issues, fixes and unknowns. It skips unsupported types and holds plans with no coverage for review. See [controls, exit codes and CI integration](review/).

## What the Terraform stack deploys

Deploy Linux VMs that can reach a private container registry and a private Key Vault over HTTPS. A fresh deployment has **no public VM IPs, no inbound SSH rule, no general internet egress and no VM data roles**.

Each VM has its own managed identity. A worker can pull images while a separate application reads secrets. Both permissions are opt-in.

[Try the tests](#try-the-tests) · [Plan a deployment](#plan-a-deployment) · [Troubleshoot and remove](docs/operations.md#troubleshooting)

## Architecture

![Azure network diagram showing the workload subnet, both private endpoints, registry and vault, and linked DNS zones](docs/architecture.svg)

| Path | Default behavior |
| --- | --- |
| Internet → VMs | No public IPs, load balancer or inbound allow rules |
| VM → another VM | Denied, including traffic inside the workload subnet |
| VM → registry or vault subnet | TCP 443 allowed in both the originating and receiving NSGs |
| VM → public package mirrors | Denied. Plan a private patching path before running long-lived workloads |
| VM identity → images or secrets | No grants until enabled for that VM |
| Public clients → registry or vault | Public network access and trusted service bypasses disabled |

The NSGs include explicit inbound and outbound denials at priority 4096, ahead of Azure's default allows. Azure platform traffic such as built-in DNS and metadata has special handling. See [security boundaries](docs/operations.md#security-boundaries).

## Try the tests

From a clean checkout, use Terraform 1.17.3, Python 3.10+ and Node.js 20+. Initialization downloads the locked AzureRM provider. The tests use mock resources and need no Azure credentials.

```bash
node --test tests/*.test.mjs
terraform fmt -check -recursive
terraform init -backend=false -lockfile=readonly
terraform validate
terraform test
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

[GitHub Actions](.github/workflows/terraform.yml) runs these checks, evaluates a Terraform-generated mock plan, and plays the challenge in Chrome at five screen sizes on pushes to main and pull requests. The workflow has read-only repository permissions and no Azure deployment step.

## Plan a deployment

> [!IMPORTANT]
> Applying creates billable resources, including ACR Premium, VMs, disks, two private endpoints and private DNS zones. Key Vault purge protection reserves a deleted vault name for up to 90 days. Read the [deployment prerequisites](docs/operations.md#before-you-plan) first.

For Bash with Azure CLI and an existing **public** SSH key file, select the intended subscription and review the example values.

```bash
az login
az account set --subscription "<subscription-id>"
export ARM_SUBSCRIPTION_ID="$(az account show --query id -o tsv)"
export TF_VAR_ssh_public_key="$(cat "$HOME/.ssh/id_ed25519.pub")"
cp terraform.tfvars.example terraform.tfvars
```

Edit `terraform.tfvars`. Pick a unique deployment name and a non-overlapping VNet range. Then run the following commands.

```bash
terraform init -lockfile=readonly
terraform plan -out=review.tfplan
terraform show review.tfplan
```

Only after reviewing the plan and costs, run `terraform apply review.tfplan`. Keep saved plans and state private. [PowerShell instructions and teardown](docs/operations.md) are also available.

### Give different VMs different permissions

Replace the `instances` block in [terraform.tfvars.example](terraform.tfvars.example) with the following example to create three VMs.

```hcl
instances = {
  worker = { acr_pull = true }
  api    = { read_vault_secrets = true }
  batch  = {}
}
```

The worker gets `AcrPull` across this registry. The API gets `Key Vault Secrets User` across this vault. The batch VM receives neither grant. Use separate vaults or narrower assignments for workloads that should see only specific secrets. Renaming a map key replaces the VM and its identity.

## Modules

| Module | Responsibility |
| --- | --- |
| [network](modules/network) | VNet, three private subnets, explicit NSG rules and subnet associations |
| [linux-vm](modules/linux-vm) | One Ubuntu Gen2 VM, private NIC, SSH key, secure boot, vTPM and system-assigned identity |
| [services](modules/services) | ACR Premium and RBAC-enabled Key Vault with purge protection |
| [private-link](modules/private-link) | Two endpoints, private zones, VNet links and DNS zone groups |

The [root configuration](main.tf) creates a resource group, connects the modules and assigns [optional roles](access.tf). The [operations guide](docs/operations.md) covers all inputs, private administration, DNS verification and lifecycle decisions.

## Contribute a review scenario

Have a subtle Terraform change that deserves a second look? [Add a synthetic case](CONTRIBUTING.md) with a clear reason for the decision. Keep real infrastructure, customer details and plan files private.

Released under the [MIT license](LICENSE).
