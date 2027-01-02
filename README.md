![DiffQuay — Replay requests. Compare responses. Check API contracts.](brand/github-banner.png)

# DiffQuay

[![Build and tests](https://github.com/raufokumus/diffquay/actions/workflows/verify.yml/badge.svg)](https://github.com/raufokumus/diffquay/actions/workflows/verify.yml)
[![API contracts](https://github.com/raufokumus/diffquay/actions/workflows/contracts.yml/badge.svg)](https://github.com/raufokumus/diffquay/actions/workflows/contracts.yml)
[![JSON comparison](https://github.com/raufokumus/diffquay/actions/workflows/comparison.yml/badge.svg)](https://github.com/raufokumus/diffquay/actions/workflows/comparison.yml)

[![Portable suite](https://github.com/raufokumus/diffquay/actions/workflows/suite.yml/badge.svg)](https://github.com/raufokumus/diffquay/actions/workflows/suite.yml)

**Catch API regressions even when every request returns HTTP 200.** Record a local API, group GET requests into a suite and replay them against the next build. Compare JSON structure, track latency and run the same suite in GitHub Actions without copying a database.

[Latest stable download](https://github.com/raufokumus/diffquay/releases/latest) · [v0.7.0 release notes](releases/v0.7.0.md) · [Quick start](#quick-start) · [Regression suites](#regression-suites) · [GitHub Action](#diffquay-github-action) · [CLI](#cli-reference) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

## What's new in v0.7.0

Decide which changes should fail a build, then inspect the result down to a single endpoint. In this example both endpoints return HTTP 200. The users response has two unexpected changes against an allowance of one. The suite drops from 100% to 50% passing.

![Save a policy in Policy Studio, import a CI report and isolate a regression in the users endpoint](dashboard/ci-demo.gif)

The demo uses synthetic local responses and example timestamps. Try the same workflow with your own test API.

1. **Define the rules.** Import the [sample policy](testdata/ci/batch-policy.json) in **Policies**. Adjust strictness, ignored JSON pointers and the maximum number of changes. Save a named revision in the [SQLite library](#shared-endpoint-policies).
2. **Pin and share.** In **Suites**, map each GET recording to a rule, apply the revision and export a [portable v2 bundle](testdata/ci/store.v2.suite.json). A later policy edit leaves the suite pinned.
3. **Run in CI.** The [GitHub Action](#diffquay-github-action) runs v1 and v2 bundles without SQLite and writes JSON, Markdown and JUnit. For offline fixtures, use [batch policies](#shared-endpoint-policies) instead.
4. **Review a regression.** Open [CI reports](#ci-report-explorer), import the artifact ZIP or [connect GitHub](#github-actions-sync). Compare branch and commit results, inspect PR regressions and filter pass rate, mean latency and P95 by path.

## From a passing suite to a regression

Both GET requests still return 200. The users endpoint changes `balance` from a string to a number. The pass rate drops from 100% to 50%. Expand **Findings** to see exactly which field changed.

![Import two GET checks, run them twice and inspect a balance type regression](dashboard/suites-demo.gif)

**Try it with Docker Compose.** From a [source checkout](#quick-start), run `docker compose up --build -d --wait`. Open [Suites](http://127.0.0.1:4311), choose **Suites → Import JSON** and select [store.suite.json](testdata/ci/store.suite.json). Enter `http://127.0.0.1:4000` as the import target, save and click **Run suite**. Expect two passes. The GIF uses a separate synthetic API that changes between runs. The bundled demo API stays fixed.

- [Schedule recurring checks](#schedule-a-suite) and [send webhook summaries](#webhook-notifications) without leaving a browser open.
- [Review performance](#performance-and-reports) with pass rate, mean latency and P95 charts. Export HTML or PDF for a specific comparison.
- [Share a suite](#portable-suites) or [run it in CI](#diffquay-github-action). Only GET recordings are eligible. Review paths and field names before sharing.
- [Check an API contract](#contract-explorer) using OpenAPI 3.0 or Swagger 2.0.

## One profile for local replay and CI

An orders endpoint changes the type of `quantity` from number to string and adds `currency`. Your team also expects item IDs to change. Import the [Orders profile](testdata/ci/orders.json) in **Traffic → Rules**, review `/items/*/id` and apply it. Strict mode reports both structural changes while ignoring IDs across the array.

![Import the Orders profile, apply a wildcard and inspect two findings in a replay](dashboard/profiles-demo.gif)

**Try the comparison without a server.** Use this source checkout and Go 1.26+. Older binaries such as v0.4.0 do not support profiles.

```sh
go build -o diffquay .
./diffquay diff --profile testdata/ci/orders.json testdata/ci/baseline.json testdata/ci/breaking.json
```

On Windows build `diffquay.exe` and use `.\diffquay.exe`. The example exits with code 1 and prints two findings.

```text
$/items/0/quantity type changed (number -> string)
$/items/1/currency added
```

Replace `breaking.json` with `candidate.json` to see a passing comparison. Add `--json` before the file paths for structured output. The [CI gate](#json-comparison-in-ci) also writes JUnit XML and a Markdown summary. An exclusion changes the findings, not the stored data. Review field names before sharing profiles or reports.

[Comparison profiles](#comparison-profiles) · [Contract checks](#contract-checks) · [Privacy](#privacy-and-limits) · [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)

## Contract Explorer demo

![Load a sample contract, validate two local GET responses and open the saved run](dashboard/demo.gif)

One of two responses matches. The other returns a string for `balance`. Four operations are skipped, so compatibility is **50%** and coverage is **33.3%**. [Run the same example](#quick-start) using the bundled demo ports.

## What does it catch?

Both builds of a billing API return HTTP 200. One returns a numeric balance, the other returns a string. A client doing arithmetic can break even though every status check passes.

| Recorded | Replayed | Finding |
| --- | --- | --- |
| `"balance": 1250` | `"balance": "1250"` | Type changed |
| `"name": "Rauf"` | `"full_name": "Rauf"` | `name` disappeared. DiffQuay does not infer a rename. |

![The replay inspector highlights a removed field and a changed type in a sample order](dashboard/comparison.png)

| If you have… | Start here | What is compared |
| --- | --- | --- |
| Two response files | [Offline comparison](#offline-comparison) | JSON structure |
| Two local API builds | [Record and replay](#record-and-replay) | Status, body presence and response structure |
| A specification and a running API | [Contract explorer](#contract-explorer) | Live response against a declared operation |
| Two specifications | [Contract checks](#contract-checks) | Potentially incompatible changes before deployment |

## Quick start

From a checkout, choose Docker for the bundled demo or a native installation for services running directly on your computer.

```sh
git clone https://github.com/raufokumus/diffquay.git
cd diffquay
```

### Docker Compose

Install Docker with Compose v2 or later and Linux containers. Run the following command from the repository root.

```sh
docker compose up --build -d --wait
```

1. Open [the dashboard](http://127.0.0.1:4311) and select **Contracts → Load example**.
2. Leave **Local API origin** at `http://localhost:3000`. Select **GET /api/users/42** and click **Validate response**.
3. Change the port to `4000` and validate again. The second API returns a string where the contract requires a number.
4. Click **Validate all** without filling in the ID parameter. Expect **50% compatibility** and **33.3% coverage**. Two of the six operations ran. One matched, one failed, three writes were excluded and one GET lacked a path value.
5. Choose **View saved run** to review the evidence and download an HTML or PDF report.

The first build downloads Go, Node.js and Chromium. The demo services share the dashboard container’s network namespace. Inside Compose, `localhost` refers to that namespace. For a custom service, use a Compose override with `network_mode: service:dashboard` and a free internal port, or use the native setup.

Stop the stack with `docker compose down`. Keep the named `history` volume to retain your data.

### Native setup

Use **Go 1.26+** for the CLI and **Node.js 24** for the dashboard and demo. The CLI can run independently.

```sh
# Linux or macOS
go build -trimpath -o diffquay .
```

```powershell
# Windows PowerShell
go build -trimpath -o diffquay.exe .
```

From the repository root, start the [native dashboard](http://127.0.0.1:4310).

```sh
cd dashboard
npm ci
npm run build
npm start
```

Run `node demo.cjs` from the repository root in a separate terminal to start both demo APIs. **Traffic → Try demo → Preview comparison** also works without a server and does not save a replay.

## Regression suites

Rebuild the dashboard and CLI together or use `docker compose up --build -d --wait`.

1. Open **Suites** and select up to 20 of the latest 300 unmasked GET recordings. Filter by path and check the recording and session IDs. Simulated traffic and writes are excluded.
2. Name the suite, review the local target and optionally apply a profile under **Rules**. **Save suite** stores a fixed selection, target and base rules in SQLite. Optionally [pin a policy version](#shared-endpoint-policies) to override the base rules.
3. Choose **Run suite** to send real GET requests in selection order. Use a test API you control. A replay error leaves the remaining requests in the queue.
4. Select **Run** and **Compare with** to review two of the latest 30 runs. Each replay checks the original recording. A pass becoming a mismatch is a regression. The reverse is a recovery. Errors are tracked separately. Expand **Findings** for structural details.

Deleting a suite removes its run history and keeps the original recordings and individual replay reports. The 30-run window limits the view only.

### Portable suites

In **Suites**, choose a group and select **Export JSON**. On another installation, select **Import JSON**, inspect the paths, choose a unique name and enter a local target. Saving creates a new suite and a Traffic session with fresh IDs. No requests are sent until you run the suite. Imported recordings use zero as a placeholder for unavailable original timing.

The [example file](testdata/ci/store.suite.json) uses `diffquay.suite` version 1. It contains 1–20 GET requests, expected statuses, structural response shapes and comparison rules. Omit `shape` for no body. Use `"shape": null` for JSON null. Scalar values become type placeholders. Files are limited to 1 MiB and 64 levels of shape nesting. Targets, response time limits, history, schedules and webhook destinations stay local. Review paths, names and field keys before sharing.

With a pinned policy, **Export JSON v2** includes the policy name, source revision, complete v1 policy document and a mapping in request order. An empty mapping entry selects policy defaults. Review all policy keys and JSON pointers, including unused rules, before sharing. Importing reuses an identical local revision or creates a separate policy when the name conflicts. Original suite rules remain available if you detach the policy. Without a pin, export stays on v1.

The [v2 example](testdata/ci/store.v2.suite.json) allows one type change in the users response. Change `maxChanges` to 0 to see the check fail.

From the repository root, build the CLI and start the demo with `node demo.cjs`. In another terminal run

```sh
cd dashboard
node app/suite-runner.mjs run --bundle ../testdata/ci/store.v2.suite.json --target http://127.0.0.1:4000 --limit 5000
```

Bundle runs stream each structural recording to the Go CLI over stdin. They require no SQLite database or Node SQLite module and never write history. Use a CLI built from the same checkout. Use either `--suite` or `--bundle`.

### DiffQuay GitHub Action

The [composite action](action.yml) builds the CLI and runs a bundle on a Linux runner. Check out your repository and start your test API on the runner before this step. The [working example](.github/workflows/suite.yml) uses the bundled demo API.

```yaml
- uses: raufokumus/diffquay@main
  id: regression
  with:
    bundle: tests/store.suite.json
    target: http://127.0.0.1:4000
    limit-ms: '5000'
- uses: actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f # v6
  if: always() && steps.regression.outputs.results != ''
  with:
    name: diffquay-suite
    path: ${{ steps.regression.outputs.results }}
```

Use a reviewed commit SHA in place of `main` for reproducible builds. The action sets up Node 24 and Go, writes a step summary and exposes `results` and `exit-code`. A failed check fails the step. Completed runs include `summary.json`, `summary.md` and `junit.xml`. In pull request checks, open the workflow summary for expected and actual status, duration, findings versus allowance, mapped policy and strict mode per request. Failed requests add check annotations. No PR comment or write permission is needed. Reports include GET paths and policy labels. They omit response bodies. Invalid inputs may produce only an error summary. Use a disposable local API with trusted fixtures. Even GET requests can have side effects.

### CI Report Explorer

Open **Dashboard → CI reports → Import report** and select a DiffQuay portable suite Actions artifact ZIP (up to 4 MiB, exactly one `summary.json`) or the JSON file itself (up to 1 MiB). A complete per-request summary is required. The browser checks outcomes and recomputes totals before saving. No GitHub token or server upload is involved.

1. Review the suite group and UTC completion time. For older summaries, enter a group and verify the suggested file modification time. Keep different projects and environments in separate groups.
2. Choose a current run and an earlier baseline. Reports are ordered by completion time. The chart labels use local import IDs. New Action summaries also include the GitHub run ID and attempt.
3. Filter GET paths to recalculate pass rate, mean and P95 latency through the current run. Missing data produces gaps. The outcome selector filters only the table. Repeated paths match by occurrence in request order. Inspect rule and timing limits when outcomes differ.

Up to 100 reports are saved in IndexedDB for this browser profile and dashboard origin. Use the trash button to remove the selected run. Clearing site data removes the library. Retain the original artifacts for backup.

### GitHub Actions sync

1. Set `DIFFQUAY_GITHUB_TOKEN` in the **dashboard server environment** and restart the server. For Compose, recreate the dashboard service after setting the variable. Use a fine-grained token scoped to the selected repository with [Actions read access](https://docs.github.com/en/rest/actions/artifacts#download-an-artifact). Do not put it in the browser, a suite, repository files or a public environment variable. Keep this local dashboard on a trusted machine. Without a token you can check public artifact availability and still import files manually.
2. Open **CI reports → GitHub → Connect repository**. Enter `owner/repo` and the exact artifact name (default `diffquay-suite`). Each artifact must contain one portable suite `summary.json`. The dashboard checks on connection, on reload and every five minutes while the dashboard page is open. **Sync now** starts another check. One connection is saved per browser origin. Disconnect stops polling and keeps existing reports.
3. Sync checks the latest 50 matching artifacts, skips expired or previously seen IDs and imports up to five per check. The 100-report browser limit still applies. Remove older reports to free space. Synced reports use GitHub artifact creation time, repository, run, branch and commit metadata. Manual imports remain separate.
4. Filter the current run list by branch, SHA prefix or PR number such as `#42`. Use **Compare with** to choose an earlier commit from the same repository and suite. The PR table shows the latest synced run for each PR with a single unambiguous GitHub association. It prefers an earlier push at the exact base SHA and labels a fallback to the target branch. If GitHub omits the association (including some fork runs), select the baseline manually. Regressions count matched endpoints that passed before and now fail. No comments or status updates are sent to GitHub.

### Schedule a suite

Open **Suites → Automation**, set an interval of 1–10080 minutes and optionally a response time limit. Select **Save automation**. The first run is due after one interval. Set the interval to 0 to disable scheduling. Saving restarts the countdown. Each run sends real GET requests to the stored target even with the browser closed.

Compose starts the scheduler with the dashboard. For native installs, run the following from `dashboard/` with Node 24 and the same `DIFFQUAY_DB` and `DIFFQUAY_BIN` settings as the dashboard.

```sh
node app/suite-runner.mjs worker
```

The worker checks every 15 seconds between batches and executes due suites sequentially. A missed interval triggers one catch-up run on restart. Concurrent starts of the same suite are rejected. After a process crash the SQLite lease expires in ten minutes. Disable schedules before restoring a database connected to a live test service.

### Webhook notifications

Set `DIFFQUAY_WEBHOOK_URL` in the environment of the dashboard, scheduler and any CI runner that should deliver events. Recreate Compose services after changing it. Use an HTTPS endpoint that accepts JSON or a test receiver on `http://127.0.0.1:PORT` in the runner's network namespace. Keep tokens in an environment secret. The dashboard shows only whether an endpoint is configured.

In **Automation**, choose **Failures and errors** or **Every run**. Notifications are off by default. A single POST sends a `suite.completed` event with numeric suite and run IDs, source, status, counts, pass rate, limit and timing summaries. No request paths, bodies, suite names or target addresses are included. Receivers must return a 2xx response within five seconds. Redirects and automatic retries are disabled. A failed delivery is shown separately from test status.

### Run a saved suite in CI

Use a trusted runner with the saved SQLite suite, its recordings, a built CLI and the test API on loopback. A clean checkout alone contains no saved suites. Do not expose a private database or webhook secret to untrusted PR code. Copy the suite ID and exact target from **Automation**. From `dashboard/` run

```sh
node app/suite-runner.mjs run --suite 1 --target http://127.0.0.1:4000 --limit 500 --junit results.xml
```

For a Compose database, run from the repository root with the dashboard already up.

```sh
docker compose exec -T dashboard node app/suite-runner.mjs run --suite 1 --target http://127.0.0.1:4000 --limit 500
```

The runner confirms the stored target, applies the suite rules and saves history without needing the web UI. Omit `--limit` to disable latency checks for this invocation. Finished runs print a JSON summary. Optional JUnit output requires a new file. Exit codes are 0 for a pass, 1 for a mismatch or slow response and 2 for replay, configuration or output errors. The repository's [verification workflow](.github/workflows/verify.yml) exercises the runner with temporary synthetic data.

### Performance and reports

Set **Next run limit (ms)** to a whole number from 1 to 60000 or leave it blank to disable the check. The limit applies to each response individually. It is saved with the run and suggested again next time. It does not change the replay timeout. Earlier runs keep their original limits.

The pass rate includes every request. A pass requires a match within the limit, including equality. A changed response that also exceeds the limit appears under **Changed** with a timing warning and counts as one failure. Replay errors lower the pass rate but contribute no timing sample.

Charts show pass rate, mean response time and nearest-rank P95 through the selected run. With fewer than 20 samples, P95 is the slowest measured response. Choose **Compare with** to see differences in milliseconds and percentage points.

Select **HTML** or **PDF** to download the selected run, trends and baseline comparison. Reports include suite names, target addresses and recorded paths. Review these before sharing. PDF uses the same local browser as Contract Explorer.

## CLI reference

Examples use `./diffquay`. In PowerShell use `.\diffquay.exe` and `curl.exe`. Inside Compose, use `docker compose exec dashboard /app/diffquay --help`. Pass `--db /data/diffquay.db` to share the dashboard database with CLI commands that accept `--db`.

### Shared endpoint policies

Open **Dashboard → Policies** to edit a v1 policy locally. Start with **Default rules** or import [the CI example](testdata/ci/batch-policy.json). Add a relative path such as `orders/list.json` and select it to override strict comparison, maximum changes or ignored JSON pointers. Leave the limit blank to inherit it. To clear inherited pointers, choose **Override** and remove all rows. Export `diffquay-policy.json` for offline checks. Unsaved edits stay in the current tab.

**SQLite library.** Name the policy and choose **Save policy**. Each save appends an immutable revision. Open **Version history** to inspect or export a revision. Restore an older revision with **Save new version**, or change its name to save a copy. A stale save is rejected if another editor saved first. Export your draft, refresh the library and reopen the latest revision before merging edits. The JSON format stays at version 1 across revisions.

**Regression Suites.** Expand **Comparison policy** on a saved suite. Select a revision, map each GET recording to an endpoint key or leave it on **Policy defaults**, then choose **Apply version**. The policy replaces base rules for manual runs, scheduled runs and CI using `--suite` on the same database. New revisions leave pins unchanged. Each recording passes when findings stay within its change limit and the latency check passes. Replay errors still fail. Expand the version in a result to inspect the rules used at run time. Choose **Use original suite rules** and **Detach policy** to revert future runs.

Use [Portable Suites v2](#portable-suites) to share a pinned policy without detaching it or altering scheduled runs.

Commit a [versioned policy](testdata/ci/batch-policy.json) alongside the snapshot directories. Each endpoint is identified by its exact response file path relative to either directory. These checks are offline and never send requests.

```json
{
  "version": 1,
  "defaults": { "strict": true, "ignore": ["/items/*/id"], "maxChanges": 0 },
  "endpoints": {
    "orders.json": { "maxChanges": 1 },
    "users.json": { "strict": false }
  }
}
```

Run the example from the repository root.

```sh
go build -o diffquay .
./diffquay diff --batch --policy testdata/ci/batch-policy.json --preview testdata/batch/before testdata/batch/after
./diffquay diff --batch --policy testdata/ci/batch-policy.json --json --junit policy.xml testdata/batch/before testdata/batch/after
```

The preview checks file names and prints effective rules as JSON without parsing responses or producing JUnit. The second command applies the rules. The quantity change in `orders.json` is allowed and `users.json` passes. Set the orders limit to zero to fail this example. A count allowance can cover any structural finding, including removals.

| Field | Behavior |
| --- | --- |
| `version` | Required integer 1. Use UTF-8 JSON up to 1 MiB. |
| `defaults` | Optional shared settings. Built-in defaults are `strict: false`, `ignore: []` and `maxChanges: 0`. |
| `endpoints` | Required object. Use forward slashes for nested files. Names are case-sensitive. An empty object applies defaults everywhere. |
| `strict` | Include added fields and array length differences when true. Removals and type changes are always checked outside ignored paths. |
| `ignore` | Up to 32 JSON pointers. An endpoint list replaces the default list. Use `[]` to clear it. Array wildcards are supported in pointers only. |
| `maxChanges` | Inclusive per-file allowance from 0 to 2147483647. Added or removed files always fail. |

Omitted endpoint fields inherit their defaults. Duplicate keys, unknown settings and paths absent from both directories are errors. Keep the policy outside the snapshot directories. Do not mix `--policy` with `--profile`, `--strict`, `--ignore` or `--allow-changes`.

The [JSON comparison workflow](.github/workflows/comparison.yml) runs the example in its own job and uploads the plan, report and JUnit XML. In other CI systems run the built CLI directly and preserve its exit code. Review policy changes alongside fixture updates. The composite Action runs HTTP suites. Use the CLI for directory comparisons.

### Batch checks in CI

Use the v0.7.0 CLI or build from this checkout to try the included fixtures.

```sh
go build -o diffquay .
./diffquay diff --batch --json --profile testdata/ci/orders.json --allow-changes orders.json=1 --junit batch.xml testdata/batch/before testdata/batch/after
```

The profile ignores item IDs. One quantity type change remains in `orders.json`. The command exits with 0, reports one finding with status `allowed` for that file and writes two passing JUnit cases. Omit the allowance and choose a fresh XML filename to see the same change fail.

- Repeat `--allow-changes relative/path.json=N` for exact paths using forward slashes. Limits count structural findings after applying comparison rules. Any change type can consume the allowance. Unlisted files have a limit of zero.
- Added and removed files always fail. Exit 1 means at least one file failed. Exit 2 indicates invalid input or an output error, including duplicate or unmatched limits and existing JUnit files.
- `--junit` requires a new output file. Reports may include file names and field paths. Only the offline CLI supports these flags.

### Offline comparison

See [configurable comparisons](ROADMAP.md) for `diff --strict`, `--ignore` and `--json`.

**New in v0.6.0** — [Compare entire snapshot directories](ROADMAP.md#try-a-batch-from-a-source-build) with `diff --batch`. Build from source to use this command.

No running API is needed. The included fixtures deliberately produce two findings and exit with code 1.

```sh
./diffquay before.json after.json
```

```text
$/balance type changed (number -> string)
$/name removed
```

### Record and replay

With `node demo.cjs` running, start the recorder from the repository root.

```sh
./diffquay record --target http://127.0.0.1:3000
```

In another terminal at the same location, send traffic **through the recorder**, then replay against the second API.

```sh
curl http://127.0.0.1:8787/api/users/42
./diffquay history
./diffquay replay --target http://127.0.0.1:4000
```

Each recording starts a new session. Replay uses a snapshot of the latest nonempty session. Press Ctrl+C in the recorder and demo terminals when finished.

| Command or option | Purpose |
| --- | --- |
| `history --session 3` | List requests from session 3 |
| `replay --session 3 --target http://localhost:4000` | Compare eligible GET requests in that session |
| `report diffquay.db 12 http://localhost:4000` | Replay **request ID** 12, save a report and print its ID |
| `record --listen 127.0.0.1:9090 --target http://localhost:3000` | Change the recording port |
| `--db PATH` | Choose a SQLite file for record, history or replay |
| `--file session.jsonl` | Use JSONL instead of SQLite for record or replay. Existing files are never overwritten. |

For comparison commands, exit code **0** means no tracked differences, **1** means findings and **2** means an input or execution error. The `report` command prints a saved ID on success. Set `NO_COLOR=1` for plain terminal output.

The traffic inspector refreshes every two seconds and shows the latest 100 sessions and 200 requests per session. Select **Run replay** for one request or **Filtered GET** for matching reads. **Reports** lists the 200 most recent saved comparisons. CLI session replay prints results without saving them.

<details>
<summary>View the traffic inspector</summary>

![Recorded paths, response times and a masked response schema](dashboard/preview.png)

</details>

### Replay rules

Available since v0.5.0. Rebuild both the CLI and dashboard or run `docker compose up --build -d --wait`. Use real recordings in **Traffic**. The simulated preview has fixed results.

1. Set the replay target and choose a request or **Filtered GET**.
2. Open **Rules**. Enable **Strict mode** to count added fields and array length changes. Enter one JSON Pointer or array wildcard path per line under **Excluded paths**, for example `/meta/requestId` or `/items/0/debug`.
3. Choose **Apply rules → Run replay**. **Reports** shows the rules used for that run. Excluded fields remain visible in the recorded and replayed shapes. Exclusion does not redact data. Avoid sensitive keys because paths are saved in SQLite.
4. **Reset rules** restores the defaults. Changing the target or reloading clears active rules. Older reports use default settings.

The dashboard accepts 32 distinct paths of up to 256 UTF-16 code units each. Use `~1` for a slash and `~0` for a tilde. Excluding an array index does not suppress a length change on its parent. Status changes and missing or unexpected bodies always count.

```sh
./diffquay replay --target http://localhost:4000 --strict --ignore /balance
./diffquay report diffquay.db 1 http://localhost:4000 --strict --ignore /balance --ignore /name
```

Replace `1` with a recorded request ID. Session replay supports SQLite and JSONL. The report command saves one result and prints its ID. Write replay still requires an explicit method and fresh JSON.

### Comparison profiles

<details><summary>View the comparison profile editor</summary>

![A saved Billing checks profile with strict mode enabled and one excluded JSON path](dashboard/profiles.png)

</details>

In **Traffic**, enter the **Replay target** before opening **Rules**. Profiles are available with real recordings or an empty history. The simulated demo uses fixed comparisons.

1. Set strict mode and excluded paths. Enter a name such as `Invoices` and click **Save profile**. This saves a local copy. **Apply rules** activates the displayed settings for the next single or filtered replay.
2. Choose a **Saved profile** to preview its rules. **Update profile** saves edits, including renames. **Save as new** creates a separate copy. Names are unique per target, so two different ports can each have an `Invoices` profile.
3. Changing the target clears active rules. Selecting a profile under **Other targets** leaves the replay URL unchanged. Review the paths before applying them or saving a copy for this target.
4. **Delete** asks for confirmation. Deleting a profile keeps the current rules and past reports intact. **Reset rules** clears the active comparison settings. **Cancel** discards unapplied edits but does not undo a save or deletion.

Profiles store the name, exact local origin, strict mode and excluded paths in the dashboard SQLite database. Keep secrets out of names and paths. Reports preserve the rules used at replay time, independent of later profile edits. If another tab changes a profile, reopen **Rules** before editing it again.

### Portable profiles and array wildcards

In **Traffic → Rules**, **Export JSON** downloads the current name and rules, including unsaved edits. **Import JSON** loads a draft without changing the replay target, running a request or overwriting a saved profile. Review paths before choosing **Apply rules** or **Save profile**. Share only sanitized names and paths.

The [Orders example](testdata/ci/orders.json) uses the v1 format. Supply UTF-8 JSON without a BOM, up to 64 KiB. Extra fields such as `target` are rejected.

```json
{"version":1,"name":"Orders","rules":{"strict":true,"ignore":["/items/*/id"]}}
```

A standalone `*` matches any one array index. `/items/*/id` skips each item's `id` subtree, including added and removed IDs. `/groups/*/items/*/id` handles nested arrays. For objects, `*` matches only a key literally named `*`. Strict mode still checks parent array lengths. Arrays are compared by index.

Use `--profile` instead of inline `--strict` or `--ignore` options. Quote wildcard paths in shell commands.

```sh
./diffquay diff --json --profile testdata/ci/orders.json testdata/ci/baseline.json testdata/ci/candidate.json
./diffquay replay --target http://localhost:4000 --profile testdata/ci/orders.json
./diffquay report diffquay.db 1 http://localhost:4000 --profile testdata/ci/orders.json
```

### JSON comparison in CI

The [JSON comparison workflow](.github/workflows/comparison.yml) checks the bundled Orders fixtures on pull requests and pushes to `main`. Set the default paths in the workflow to check your own sanitized responses. For a one-off run, open **Actions → JSON comparison → Run workflow** and supply repository-relative paths for the baseline, candidate and profile. Set `max_changes` to a nonnegative integer (default 0). Use `testdata/ci/breaking.json` as the candidate to see two findings.

Other CI systems can run the same gate from the checkout with Python 3.9+ and a built CLI. On Windows use `python` and `.\diffquay.exe`.

```sh
python3 .github/compare.py ./diffquay testdata/ci/baseline.json testdata/ci/breaking.json testdata/ci/orders.json --max-changes=2
```

The gate returns 0 within budget, 1 above budget and 2 for input or execution errors. It writes `report.json`, `junit.xml` and `summary.md` under `diffquay-results/`. Actions uploads the files even on comparison failure and retains them for seven days. JSON reports include field paths. The workflow does not deploy services or change merge rules.

## Contract checks

DiffQuay reads self-contained **Swagger 2.0** and **OpenAPI 3.0.x** files in JSON or YAML. Internal references are supported. External references and OpenAPI 3.1 are unsupported.

```sh
./diffquay spec contracts/openapi.yaml
./diffquay spec testdata/baseline.yaml testdata/breaking.json
```

The first command validates the demo contract. The second compares two small fixtures, exits with code 1 and prints the following findings.

```text
BREAK GET /api/users/42 200 application/json.balance  type [number] -> [string]
BREAK GET /api/users/42 200 application/json.name  field removed
2 potential breaking changes
```

The checker flags removed operations, response codes, media types and properties, newly required inputs, type changes and weakened response guarantees. Review each finding. Composed schemas, authorization rules, enums, formats and numeric limits are not fully modeled.

### Pull requests

Place complete specifications under `contracts/` using `.yaml`, `.yml` or `.json`. The [compatibility workflow](.github/workflows/contracts.yml) validates files on push. On pull requests it compares the base commit with the proposed merge by path. Removing or renaming a contract fails the check. New contracts must validate. Read the Actions job summary for details.

To block incompatible merges, make **OpenAPI compatibility** a required check in your repository rules.

## Contract explorer

Open **Contracts → Open contract**, select a file up to 2 MiB, search by method, path or summary and supply any path parameters. Choose a trusted local HTTP origin explicitly. DiffQuay never selects a target from the uploaded file.

Live validation checks the status, content type, expected body presence and JSON schema. A missing schema or non-JSON response may leave the body unverified. Captured shapes alone cannot reproduce full schema validation.

### Contract library

**Save to library** stores the complete text in local SQLite after confirmation. Remove credentials and sensitive examples first. Otherwise the uploaded file stays in memory. **Library** lets you search, reopen, download and remove revisions. Identical text reuses an existing revision. Changing the text creates a new one, even if the version number stays the same. Removing a revision preserves test history.

<details>
<summary>View saved Swagger and OpenAPI revisions</summary>

![Contract library with search and version-specific controls](dashboard/library.png)

</details>

### Writes and masking

POST, PUT and PATCH require individual confirmation in the dashboard. The JSON editor displays the original input. **Masked preview** shows detected sensitive fields. The target receives the original body. The demo APIs return static responses without changing stored data.

For native recording, explicitly enable write forwarding. Every eligible write received by this recorder is forwarded without a second prompt.

```powershell
.\diffquay.exe record --allow-writes --target http://localhost:3000
```

From another PowerShell terminal, send a test request. Replace 12 with its actual request ID before replaying.

```powershell
Invoke-RestMethod http://127.0.0.1:8787/api/users/42 -Method Patch -ContentType application/json -Body '{"name":"Test"}'
'{"name":"Replay"}' | .\diffquay.exe report diffquay.db 12 http://localhost:4000 --write PATCH
```

The explorer checks a declared JSON request schema before sending. Replay requires fresh JSON and the recorded method. It does not revalidate the request against a contract. Masked paths cannot be replayed. Check a timed-out write’s effect before retrying.

### History and reports

**Validate all** runs eligible GET operations sequentially. Search to narrow the scope. **Stop after current** preserves finished results. Both completed batches and single checks save automatically. Closing the browser during a batch can lose unfinished work.

| Metric | Calculation |
| --- | --- |
| Compatibility | Matches divided by matches plus mismatches. A dash means no conclusive checks. |
| Coverage | Conclusive checks divided by all operations in scope. |

Skipped writes, missing parameters, network errors, unverifiable bodies and cancellations reduce coverage. Undocumented status codes count as mismatches.

![Compatibility and coverage over seven example runs](dashboard/trends.png)

**Contracts → Test history** groups results by exact contract text, target, mode and operation list. Parameter values can vary. Select a chart point to inspect a run. Each page holds 30 runs. Gaps show stopped runs or missing scores. Changes are measured in percentage points.

Choose **HTML** or **PDF** to export a selected run with up to 30 runs of trend context. HTML works offline. Docker includes Chromium for A4 PDF output. Native PDF generation uses Edge on Windows or Chrome elsewhere unless overridden.

## Configuration

| Variable | Scope | Default |
| --- | --- | --- |
| `DIFFQUAY_PORT` | Compose host port | `4311` |
| `DIFFQUAY_DB` | Dashboard database | Repository-root `diffquay.db` or `/data/diffquay.db` in Docker |
| `DIFFQUAY_BIN` | Dashboard CLI path | Repository-root executable or `/app/diffquay` |
| `DIFFQUAY_WEBHOOK_URL` | Optional summary receiver | Unset by default. Keep this URL secret. |
| `DIFFQUAY_BROWSER` | PDF renderer | Platform browser or `/usr/bin/chromium` in Docker |

Use absolute paths for file overrides. Restart the dashboard after changing them.

## Privacy and limits

- Use trusted local services and synthetic data. The app has no login. Keep it on loopback. Even GET requests can have side effects.
- Dashboard targets use HTTP on `localhost` or `127.0.0.1` with explicit ports. Requests omit credentials and query strings. Redirects are not followed. JSON bodies are limited to 2 MiB and target requests time out after 10 seconds.
- Recordings replace scalar values with type placeholders. Sensitive subtrees may collapse. Heuristics can miss secrets in paths, keys, metadata and diagnostics. Review files before sharing.
- Structural comparison ignores scalar value changes. Strict mode also checks added fields and array lengths. Array elements are compared by index over the shared length. Timings are individual observations.
- Native and Docker databases are independent. Saved specifications are unencrypted. Removing a library entry does not erase backups. See the [security and quality review](REVIEW.md).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No traffic appears | Send requests to port 8787 and confirm both tools use the same database. |
| Docker cannot reach a host API | Use the native dashboard or share the Compose network namespace with the test service. |
| A write is skipped | Choose one request, provide fresh JSON and confirm. Bulk mode runs GET only. |
| PDF export fails | Check the browser executable or export HTML. |
| A comparison exits with 1 | Inspect the findings. The bundled breaking fixtures trigger this by design. |

## Development

The [Go CLI](main.go) handles HTTP capture, replay and schema validation. The [Next.js dashboard](dashboard/app) reads SQLite history and invokes the local Go executable for checks. [Demo contracts](contracts/) and [fixtures](testdata/) exercise both paths.

Run from the repository root with Go and Node.js installed.

```sh
go mod verify
go test ./...
go vet ./...
cd dashboard
npm ci
node --test "*.test.mjs"
npm run build
```

[GitHub Actions](.github/workflows/verify.yml) also runs dependency scans. Version tags build CLI archives for Windows x64, Linux x64 and ARM64, and macOS Intel and Apple silicon. To prepare a draft, align the dashboard version and lockfile, add `releases/vX.Y.Z.md` and prefix the final commit message pushed to `main` with `[draft release]`. After verification and packaging, Actions creates an unpublished GitHub Release with five archives and `SHA256SUMS`. Published releases are left unchanged. To replace the five archives and checksums of an existing draft, use the exact commit message `[draft release] refresh <previous-draft-commit>` with its full 40-character target SHA. See the [brand kit](brand/) for logos and repository artwork.
