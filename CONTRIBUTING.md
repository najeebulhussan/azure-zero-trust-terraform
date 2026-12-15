# Contributing

## Turn a review mistake into a challenge

Start with [a synthetic scenario proposal](https://github.com/najeebulhussan/azure-zero-trust-terraform/issues/new?template=review-case.yml) or a pull request. Use invented data. Never paste a plan, state, tenant ID, customer name, production hostname, token, SSH key or log into an issue.

1. Pick one [existing control](review/README.md#policy-scope) and one realistic change. Include the relevant unchanged fields and a short description of the operator's intent.
2. In [cases.mjs](docs/cases.mjs), use the existing `scenario` helper. Show the edited field in the diff. Place the new case after existing cases to preserve the default round.
3. Explain the outcome in one or two sentences. Give the next useful step. Distinguish a configuration policy from an actual network path.
4. Extend the independent expected verdicts in [the policy tests](tests/policy.test.mjs). Make sure the example exercises the shared rules instead of hard-coding a verdict in the browser.
5. In the pull request, describe the behavior and tests. Leave real Azure data out of screenshots and examples.

## Run checks

From the repository root with Node.js 20+, Python 3.10+, Terraform and Chrome installed, run the checks relevant to your change.

```bash
node --test tests/*.test.mjs
node review/build-demo.mjs --check
npm ci --prefix tests/browser --ignore-scripts
node tests/browser/play.mjs
node tests/browser/compare.mjs
python3 -m unittest discover -s tests -p 'test_*.py' -v
terraform fmt -recursive -check
terraform init -backend=false -lockfile=readonly
terraform validate
terraform test
```

For a browser preview, serve only the public directory using `python3 -m http.server 8080 --bind 127.0.0.1 --directory docs` and open [localhost](http://127.0.0.1:8080). Anything committed under `docs/` is publicly available through GitHub Pages.

Edit the [report templates](review/ui/) and [synthetic examples](review/examples.mjs) to change the [comparison demo](docs/compare.html). Regenerate it with `node review/build-demo.mjs` and include the generated file in the pull request. Never use a real plan to build the demo.

## Policy and infrastructure changes

Test the allowed, disallowed and unknown cases. Preserve the CLI exit codes, report redaction and fail-closed behavior. Describe any change in cost, scope of permissions, migration needs or replacement of infrastructure. No live Azure deployment is needed for a contribution.
