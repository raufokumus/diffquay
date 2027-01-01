# DiffQuay

[![Verify and package](https://github.com/raufokumus/diffquay/actions/workflows/verify.yml/badge.svg)](https://github.com/raufokumus/diffquay/actions)

Replay local HTTP requests against a second API version. Compare response types, missing fields, HTTP status codes and body presence. Inspect the evidence in a local Next.js dashboard.

![Side-by-side replay in sample mode](dashboard/comparison.png)

## One-command Docker setup

With Docker Compose v2 or later and Linux containers, run this from the repository root.

```sh
docker compose up --build -d --wait
```

Open [DiffQuay on port 4311](http://127.0.0.1:4311). The first build downloads Go, Node.js and Chromium. Set DIFFQUAY_PORT before startup to change the host port. No local Go or Node.js installation is required.

Choose **Contracts → Load example**, set the origin to http://localhost:4000 and choose **Validate all**. Select **View saved run** to export a report. The two demo APIs share the dashboard network namespace. Inside Compose, localhost refers to that namespace, not your computer. For another trusted service, use a Compose override with `network_mode: service:dashboard` and an unused internal port. For APIs already running on the host, use the native dashboard below.

SQLite lives in the named history volume, separate from native history. Stop with `docker compose down`. Keep the volume to retain your data. The included Go CLI is available via `docker compose exec dashboard /app/diffquay --help`.

## Export a validation report

Open **Contracts → Test history**, select the series and run, then choose **HTML** or **PDF**. Both formats include the chosen run's findings and up to 30 runs ending at that test. The HTML is self-contained. The PDF uses A4 pages. Review endpoint names, target origins and diagnostics before sharing.

Docker includes Chromium. For native PDF export install Microsoft Edge on Windows or Google Chrome elsewhere, or set DIFFQUAY_BROWSER to an absolute Chromium executable path before starting the dashboard. HTML export needs no server-side browser.

## API contracts · v0.4 preview

Validate a single file or compare a baseline and a proposed contract. No running server is required.

```powershell
.\diffquay.exe spec contracts/openapi.yaml
.\diffquay.exe spec contracts/openapi.yaml testdata/breaking.json
```

The second example intentionally exits with 1. It detects a removed name and a changed balance type. Exit 0 means no tracked changes, 1 indicates compatibility findings and 2 indicates an input or validation error.

Use self-contained Swagger 2.0 or OpenAPI 3.0.x in JSON or YAML. Internal references are resolved. External references and OpenAPI 3.1 are unsupported. The example tracks the demo API, not the dashboard internals.

### GitHub pull requests

Place complete specifications under contracts/ using .yaml, .yml or .json. The **OpenAPI compatibility** job validates files on push. On pull requests it compares the base commit against the proposed merge by file path. A deleted or renamed contract fails the check. New files must validate. Read the Actions job summary for findings. To enforce the check before merging, a repository administrator must make it required in branch rules.

Tracked signals include removed operations, response codes and media types, newly required inputs, removed properties, explicit type changes and weakened response guarantees. This is a conservative review aid. It does not fully model composed schemas, security rules, enums, formats or numeric constraints. The CLI comparison does not inspect captured traffic.

## Contract explorer

![Live JSON type mismatch](dashboard/explorer.png)

Build both components as described below. In **Contracts**, select **Open contract** for a local JSON or YAML file up to 2 MiB. Search by method, path or summary. Select a GET operation, fill its path parameters and enter an explicit local HTTP origin. **Validate response** sends a new request, never to an address inferred from the specification.

To try both outcomes, start `node demo.cjs`, select **Load example** and validate against `http://localhost:3000`. Change the port to 4000 to see a balance type mismatch.

The explorer checks documented status codes, content type, empty responses and JSON schemas. Non-JSON bodies or missing schemas are marked unverified. It does not validate response headers beyond Content-Type or use server base paths, auth or query parameters. GET is the default. POST, PUT and PATCH require individual confirmation. Uploaded files stay in memory unless explicitly saved to the library. Validation summaries are saved locally. Response values are inspected locally without storage. Previously captured shapes cannot reproduce full validation.

### Contract library

![Saved Swagger and OpenAPI revisions](dashboard/library.png)

Open **Contracts → Open contract**, select a self-contained Swagger 2.0 or OpenAPI 3.0.x file and choose **Save to library**. Confirm only after removing real credentials and sensitive examples. Uploading and validating alone do not save the source.

Use **Library** to search by title or version, reopen a revision, download its JSON or YAML source, or remove it after confirmation. Each distinct text becomes an independent revision, including edits that keep the same API version. Identical text reuses the existing revision. Removing a revision leaves historical validation results intact.

Native and Docker installations use separate SQLite stores. The library shares the local history database and stores the complete contract text unencrypted. The library is for a trusted single-user environment. There is no application login. See [security and quality review](REVIEW.md).

### JSON writes and masking

Choose **Contracts → Load example**, select POST, PUT or PATCH on /api/users/42 and enter `{"name":"Test","password":"demo-only"}`. Expand **Masked preview** to inspect what will be hidden, then confirm a single send. The demo server returns a static response without storing your changes. Real test APIs can modify data. Never retry a timed-out write without checking its effect.

- Live validation checks the declared application/json request schema when present. Single writes require valid JSON up to 2 MiB. Multipart and JSON Patch media types are not supported.
- The editor displays your input. Confirming sends the original JSON to the local service. The proxy also returns the original response to its caller. The local history stores type placeholders instead of scalar values. Sensitive subtrees can be collapsed, so their inner changes may not be detected.
- Masking recognizes common password, token, API key, cookie, email, payment and other secret fields. It also checks paths and dynamic keys for patterns such as email addresses and long identifiers. This is heuristic. Review paths, property names, contract metadata and diagnostics before sharing. Previous records and exported files are unchanged.
- A masked route cannot be replayed. In **Traffic**, select an individual write and supply a fresh body. Batches skip writes. A replay sends to the selected target without contract validation.

For native recording, opt in explicitly. Every accepted write to that recorder is forwarded without a second prompt. Keep it on a trusted test machine.

```powershell
.\diffquay.exe record --allow-writes --target http://localhost:3000
```

Send a request from a separate terminal and use its actual request ID for replay. The method must match the saved request.

```powershell
Invoke-RestMethod http://127.0.0.1:8787/api/users/42 -Method Patch -ContentType application/json -Body '{"name":"Test"}'
'{"name":"Replay"}' | .\diffquay.exe report diffquay.db 1 http://localhost:4000 --write PATCH
```

### Batch validation

![Compatibility and coverage across three operations](dashboard/score.png)

Choose **Validate all** to run eligible GET operations sequentially. Searching by method, path or summary narrows the batch to **Validate filtered**. The button count is the number of requests ready to send. Select a skipped path and supply its path values to include it on the next run. **Stop after current** keeps completed results. Select a result to inspect details.

- Compatibility = matches / (matches + mismatches). A dash means no conclusive results.
- Coverage = (matches + mismatches) / all operations in the current scope.
- Missing path values, non-GET methods, network errors, unverified responses and cancellations reduce coverage without affecting compatibility. Undocumented HTTP status codes count as mismatches. Each operation has equal weight.
- Changing the contract, filter, origin or path inputs clears the current view but preserves saved runs. A single response check does not update a previous batch.

For a mixed result, load the example against port 4000. Without an ID, two GET requests run and four operations are skipped. Expect 50% compatibility and 33.3% coverage. Enter 42 for the skipped GET operation and run all three reads for 33.3% compatibility and 50% coverage. The three writes remain excluded.

### Test history

![Example trend with seven local batch runs](dashboard/trends.png)

Open **Contracts → Test history** without reloading a specification. Both individual checks and completed or stopped batches save to SQLite. Select a chart point or use the saved run selector to inspect the timestamp, counts and endpoint findings. Arrows page through 30 runs at a time.

Series are grouped by the exact file contents, target origin, validation mode and operation list. Even a formatting edit starts a new series. Parameter values can vary. Each point is one run in execution order. Changes are percentage points versus the preceding run on that page. Stopped runs and unavailable scores leave gaps. Coverage can still be zero when there is no score.

The dashboard retains contract title, version, a series identifier, target, operation templates, status, timings and diagnostic messages in diffquay.db. Keep the database private. Validation history excludes the contract source, entered path values and response bodies. The dashboard saves at the end of each run. Closing the browser mid-run can lose that result. Earlier in-memory results cannot be recovered.

## Run the demo

Use Go 1.26+ and Node.js 24. Start at the repository root in PowerShell.

```powershell
go build -trimpath -o diffquay.exe .
cd dashboard
npm ci
npm run build
npm start
```

On Linux or macOS build with `go build -o diffquay .`. Open [the inspector](http://127.0.0.1:4310). Choose **Try demo → Preview comparison** for a simulation. Demo mode sends no replay requests and saves no reports.

## Capture a real baseline

In three new terminals at the repository root, run one command per terminal in order.

```powershell
node demo.cjs
.\diffquay.exe record --target http://127.0.0.1:3000
curl.exe http://127.0.0.1:8787/api/users/42
```

Exit demo mode. Select the captured request, enter `http://localhost:4000` and choose **Run replay**. Expect a missing name and a numeric balance that became a string. The added full_name is informational. Stop the demo and recorder with Ctrl+C when finished.

![Traffic inspector with simulated data](dashboard/preview.png)

## Read a report

- **Recorded** and **Replay** show type descriptions. Scalar values are discarded. Colors identify structural differences. New fields and array length changes are informational. Arrays are compared by index over their shared length.
- **Filtered** replays matching rows in capture order. The batch stops on the first execution error or after the current request when stopped. Each successful comparison creates a separate report, even for HTTP errors.
- **Reports** shows the latest 200 reports across sessions, newest first. The traffic inspector refreshes every two seconds and shows the latest 100 sessions and 200 requests per selected session. Filters apply to the list.
- Reports and recordings stay in `diffquay.db` until you remove the file. Set DIFFQUAY_DB and DIFFQUAY_BIN to absolute paths before starting Next.js to override the database and Go executable. The dashboard needs write access for replay.

## CLI

```powershell
.\diffquay.exe history
.\diffquay.exe history --session 1
.\diffquay.exe replay --session 1 --target http://localhost:4000
.\diffquay.exe report diffquay.db 1 http://localhost:4000
.\diffquay.exe before.json after.json
```

Replace the IDs with your own. The report command takes a request ID and prints the saved report ID. CLI replay prints comparisons without saving and defaults to the newest nonempty session. Use --db PATH for a custom database or --file PATH for JSONL instead on record and replay. JSONL files are never overwritten or automatically imported. CLI comparison exits with 0 for no findings, 1 for differences or 2 for errors.

## Local use and privacy

Keep the dashboard on loopback. There is no login. Use trusted local test services only. GET requests can have side effects. The dashboard accepts HTTP origins on localhost or 127.0.0.1 with explicit ports. Redirects are not followed. Query strings and credential headers are not forwarded. JSON bodies are sent as supplied. Responses must be empty or valid JSON within 2 MiB and 10 seconds. Paths, keys, targets and timings remain visible. Keep the database and JSONL files private.

## Verification

Run `go test ./...` and `go vet ./...` at the root. Run `npm ci` and `npm run build` in dashboard. GitHub Actions also checks Go dependency integrity, runs govulncheck, audits production npm dependencies and runs dashboard tests on pushes and pull requests. Version tags also produce a Windows x64 CLI artifact.
