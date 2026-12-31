# DiffQuay

[![Verify and package](https://github.com/raufokumus/diffquay/actions/workflows/verify.yml/badge.svg)](https://github.com/raufokumus/diffquay/actions)

Replay local HTTP requests against a second API version. Compare response types, missing fields, HTTP status codes and body presence. Inspect the evidence in a local Next.js dashboard.

![Side-by-side replay in sample mode](dashboard/comparison.png)

## Run the demo

Use Go 1.22+ and Node.js 24. Start at the repository root in PowerShell.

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

Keep the dashboard on loopback. There is no login. Use trusted local test services only. GET requests can have side effects. The dashboard accepts HTTP origins on localhost or 127.0.0.1 with explicit ports. Redirects are not followed. No query strings, request bodies or credential forwarding. Responses must be empty or valid JSON within 2 MiB and 10 seconds. Paths, keys, targets and timings remain visible. Keep the database and JSONL files private.

## Verification

Run `go test ./...` and `go vet ./...` at the root. Run `npm ci` and `npm run build` in dashboard. GitHub Actions repeats these checks on pushes and pull requests. Version tags also produce a Windows x64 CLI artifact.
