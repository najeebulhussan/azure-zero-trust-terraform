# Review an Azure Terraform plan locally

The [Apply or Block? challenge](https://najeebulhussan.github.io/azure-zero-trust-terraform/) and [CLI](cli.mjs) import the same [policy module](../docs/policy.mjs). The browser only plays [synthetic examples](../docs/cases.mjs). The CLI reads a local Terraform plan in JSON format and needs Node.js 20+ with no additional packages or Azure credentials.

## Try three decisions

From the root of a clone, run one line at a time. The second and third examples intentionally return nonzero exit codes.

```bash
node review/sample.mjs pass   | node review/cli.mjs
node review/sample.mjs block  | node review/cli.mjs --markdown
node review/sample.mjs review | node review/cli.mjs --json
```

| Verdict | Exit | When to use it |
| --- | --- | --- |
| PASS | 0 | All evaluated controls passed. Check skipped resources separately. |
| Invalid input | 1 | Fix an unreadable file, invalid arguments, malformed JSON, errored plan or unsupported major format. |
| BLOCK | 2 | At least one control failed, including pre-existing violations. |
| REVIEW | 3 | No definite failure, but the plan has an unknown checked value, incomplete planning, a covered removal or no evaluated resources. |

A block takes precedence over a review. Reports retain both findings. Each position is **one-based** in `resource_changes`. For example, `change #3` refers to `resource_changes[2]`. A `fixed` finding tracks an improvement and does not block.

## Review a real plan

First create a saved plan using the [deployment guide](../docs/operations.md). Then run this pipeline in Bash from the repository root.

```bash
set -o pipefail
terraform show -json review.tfplan | node review/cli.mjs
```

For Windows PowerShell 7, check the native exit code before proceeding.

```powershell
terraform show -json review.tfplan | node review/cli.mjs
if ($LASTEXITCODE -ne 0) { throw "Terraform policy review did not pass." }
```

To read an existing JSON file, use `node review/cli.mjs --json /private/path/plan.json`. Input must be a [Terraform plan representation](https://developer.hashicorp.com/terraform/internals/json-format) in format 1.x. A state file, plan binary and the streaming events from `terraform plan -json` are different formats.

> [!WARNING]
> Plan JSON can contain cleartext secrets. Never upload a plan to the public challenge, attach it to an issue or place it in a build artifact. Avoid shell tracing and command logging. The reviewer emits fixed rule descriptions, positions, known resource types, field names and counts. It omits raw values, file paths and addresses. Check even this limited report before sharing it.

## Use in GitHub Actions

The [composite action](../action.yml) runs on a runner with Bash and Node.js 20+. It uses the supplied file path and writes a summary of up to 100 findings. It requires no additional repository token permissions. Generate your plan in a trusted job, with Terraform’s setup wrapper disabled. Keep untrusted pull requests separate from cloud credentials.

The example pins a tested commit. Replace `review.tfplan` with the path to your saved plan. Write the JSON only to the runner’s private temporary directory and clean up even if the check fails.

```yaml
- name: Prepare the plan for local checks
  shell: bash
  run: |
    umask 077
    terraform show -json review.tfplan > "$RUNNER_TEMP/azure-review.json"

- name: Check Azure controls
  id: azure-policy
  uses: najeebulhussan/azure-zero-trust-terraform@22585c7f569a8c4e18b9b1bd0d0da6d38d5796aa
  with:
    plan-json: ${{ runner.temp }}/azure-review.json

- name: Remove temporary plan JSON
  if: always()
  shell: bash
  run: rm -f -- "$RUNNER_TEMP/azure-review.json"
```

The action fails on BLOCK, REVIEW and INVALID. Its outputs are `verdict`, `covered` and `violations`. An invalid input has no counts. Protect the binary plan and any logs separately. If you already have a trusted checkout of this project, you can stream the plan to the CLI without creating an extra file.

```yaml
- name: Review Azure controls
  shell: bash
  run: |
    set -eo pipefail
    terraform show -json review.tfplan | node review/cli.mjs --markdown >> "$GITHUB_STEP_SUMMARY"
```

## Policy scope

| IDs | Managed AzureRM resource | Required baseline |
| --- | --- | --- |
| KV01–03 | `key_vault` | Public access off, purge protection and Azure RBAC on |
| ACR01–04 | `container_registry` | Public access, admin and anonymous pull off. Network bypass set to None |
| VM01–03 | `linux_virtual_machine` | Password sign-in disabled, secure boot and vTPM enabled |
| NET01–02 | `subnet` | Default outbound access disabled, NSG policies for private endpoints enabled |
| NSG01 | `network_security_rule` and inline `network_security_group` rules | Each inbound TCP or wildcard allow covering port 22 must specify one private IPv4 host, bare or /32 |
| NSG02 | `network_security_group` with inline rules | Explicit wildcard deny in both directions |

Rules implement this repository’s baseline. Other Azure designs may legitimately use different policies. The reviewer inspects planned configuration, including no-op resources when present. It does not compute effective routing, reconcile separate NSG rules with group associations, validate all egress exceptions, resolve Azure role inheritance, prove a deployment is reachable or enforce the management host’s position outside the VNet. Inline groups with no explicit deny rules may be held or blocked when rules live in separate resources. The Terraform module tests and [post-deployment check](../docs/operations.md#verify-private-link) cover separate concerns.

Run `node --test tests/*.test.mjs` to verify the CLI, alert logic and seeded challenge sets. CI also evaluates Terraform’s default mock plan with the reviewer.
