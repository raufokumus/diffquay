# DiffQuay Suite

Check a local API against a portable suite of GET recordings. Catch changed JSON types, missing fields, unexpected HTTP statuses and slow responses. See the result in the job summary and keep JUnit XML for your test viewer.

## Quick start

Use a GitHub-hosted Ubuntu runner. Check out your project, start a disposable test API on loopback and wait for it to become ready. Then add these steps. Replace the sample path and target with your own. Pin a reviewed commit SHA for production.

```yaml
- uses: raufokumus/diffquay-action@main
  id: checks
  with:
    bundle: tests/store.suite.json
    target: http://127.0.0.1:4000
    limit-ms: '500'
- uses: actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f # v6
  if: always() && steps.checks.outputs.results != ''
  with:
    name: diffquay-suite
    path: ${{ steps.checks.outputs.results }}
```

## Policy-aware checks in v0.7.0

Export a pinned suite from **DiffQuay → Suites** or adapt [the v2 example](testdata/ci/store.v2.suite.json). Each GET maps to an endpoint key or inherits the policy defaults. The report distinguishes an allowed change from a regression. A replay error or a response over the latency limit still fails the check. Existing v1 suites keep their original rules.

## Inputs

| Input | Required | Meaning |
| --- | --- | --- |
| `bundle` | Yes | Path within the checkout to a [v1 suite](testdata/ci/store.suite.json) or [v2 suite with a pinned policy](testdata/ci/store.v2.suite.json). Up to 20 GET requests and 1 MiB. |
| `target` | Yes | HTTP origin on localhost or 127.0.0.1 with an explicit port. |
| `limit-ms` | No | Integer from 1 to 60000. A response over this limit fails. Omit for no latency check. |

## Reviewing results

Import the artifact ZIP or `summary.json` into [CI Report Explorer](https://github.com/raufokumus/diffquay#ci-report-explorer) to compare runs. Reports include the suite name, UTC completion time and, on Actions, the run ID and attempt.

## Outputs

- `results` points to a temporary directory with `summary.json`, `summary.md` and, for completed runs, `junit.xml`.
- `exit-code` reports runner outcome. A pass returns 0, a regression 1 and a runner error 2. Setup and path validation can fail before outputs exist.

The Action sets up Node 24 and Go and compiles the included CLI. It needs network access for tooling and Go dependencies. Bundles run without SQLite. PR checks show the pinned revision, mapped rule, HTTP statuses, timing and allowed or failing changes per GET in the workflow summary. Failed requests add annotations. Paths and policy labels are visible in reports. Response bodies are omitted. No API keys or extra GitHub token permissions are required. Use trusted bundles and a disposable service. Even GET requests can change state. Review paths and field names before committing fixtures.

[Dashboard and suite export](https://github.com/raufokumus/diffquay#portable-suites) · [Report a security concern](https://github.com/raufokumus/diffquay/blob/main/SECURITY.md) · [MIT license](LICENSE)
