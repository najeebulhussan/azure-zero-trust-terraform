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

## Compare two plans

[Try the interactive comparison](https://najeebulhussan.github.io/azure-zero-trust-terraform/compare.html). In **Mixed changes**, enabling Secure Boot and vault RBAC offsets two new failures. The violation count stays at three. Switch to **After fixes** or **Missing evidence** to see why a zero count can produce either PASS or REVIEW.

For a local example, run `node review/compare.mjs --demo --html > review-result.html`. Open the file directly in your browser. The sample exits with code 2 because the candidate has violations.

For your own review, use two trusted plans from the same workspace, provider configuration and planning scope. The comparison cannot verify that the inputs belong together. From the repository root, this Bash example stores the baseline JSON temporarily and streams the candidate. It preserves the decision's exit code.

```bash
(
  set -eo pipefail
  umask 077
  tmpdir="$(mktemp -d)"
  trap 'rm -f -- "$tmpdir/base.plan.json" && rmdir -- "$tmpdir"' EXIT
  terraform show -json baseline.tfplan > "$tmpdir/base.plan.json"
  terraform show -json candidate.tfplan |
    node review/compare.mjs --html "$tmpdir/base.plan.json" - > review-result.html
)
```

For existing JSON files, run `node review/compare.mjs base.plan.json candidate.plan.json` for plain text. Add one of `--markdown`, `--json` or `--html` to change the output format. Either path can be `-` to read one plan from standard input.

### Read the results

The comparison checks the planned end state of each resource. It matches supported resources by type, address and Terraform's deposed object key, using the candidate's `previous_address` for moves. Reordering entries has no effect. Duplicate or ambiguous matches produce an input error. Use the one-based positions to look up each entry in its original plan.

| Finding | Meaning |
| --- | --- |
| New | A control now fails on a previously passing or newly added resource. |
| Existing | The same control fails in both plans, even if the underlying value changed. |
| Unverified | The candidate fails and the baseline value was unknown. |
| Fixed | A known failure now passes on the matched resource. |
| Review | Evidence is incomplete. Check missing or deleted resources, unknown values and gaps in plan coverage. |

The [exit codes](#try-three-decisions) still apply. Any candidate failure blocks approval, including existing and unverified failures. A missing resource never earns a fix. Unchanged passes are omitted from the flow chart. Check skipped resources separately and verify actual network behavior after deployment.

The HTML file works offline. It contains the entire set of findings, including rows hidden by filters. **Save JSON** and **Print / PDF** also include the full set. File paths, resource addresses and raw values stay out of the report. Counts, resource types and rule outcomes can still reveal sensitive information. Review the file before sharing.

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
  uses: najeebulhussan/azure-zero-trust-terraform@2aaf2574cbdd53a45669a0a2201f5129baf6e91e
  with:
    plan-json: ${{ runner.temp }}/azure-review.json

- name: Remove temporary plan JSON
  if: always()
  shell: bash
  run: rm -f -- "$RUNNER_TEMP/azure-review.json"
```

The action fails on BLOCK, REVIEW and INVALID. Its outputs are `verdict`, `covered` and `violations`. An invalid input has no counts. Protect the binary plan and any logs separately.

For a comparison, prepare a trusted baseline with `terraform show -json baseline.tfplan > "$RUNNER_TEMP/base.plan.json"` in the same preparation step. Add the baseline path to the cleanup step and replace the check step with the following one.

```yaml
- name: Compare Azure plans
  id: azure-policy
  uses: najeebulhussan/azure-zero-trust-terraform@2aaf2574cbdd53a45669a0a2201f5129baf6e91e
  with:
    baseline-json: ${{ runner.temp }}/base.plan.json
    plan-json: ${{ runner.temp }}/azure-review.json
```

Comparison mode adds `new-violations`, `fixed` and `review-items`. The `covered` and `violations` counts refer to the candidate. Use the verdict to gate a job. A candidate with zero new violations can still fail.

If you already have a trusted checkout of this project, you can stream a single plan to the CLI without creating an extra file.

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
