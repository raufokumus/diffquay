# DiffQuay

Record local GET responses and replay the same paths against another API version. Detect HTTP status changes, missing fields, changed JSON types and empty bodies.

## Windows quick start

Build with Go 1.22+ using `go build -o diffquay.exe .` or place the supplied executable beside demo.cjs. Open three terminals in this folder.

1. Start both sample APIs with Node.js (optional for your own services).

    node demo.cjs

2. Start recording. Each run creates a new SQLite session.

    .\diffquay.exe record --target http://127.0.0.1:3000

3. Send requests through the recorder, stop recording with Ctrl+C, then replay.

    curl.exe http://127.0.0.1:8787/api/users/42
    .\diffquay.exe replay --target http://127.0.0.1:4000

Expect `$/balance type changed (number -> string)` and `$/name removed`. Stop the demo with Ctrl+C. Use --listen 127.0.0.1:9090 to change the recorder address.

## SQLite history and CLI

Run these from the same directory. Use --db PATH on each command to choose another database.

    .\diffquay.exe history
    .\diffquay.exe history --session 1
    .\diffquay.exe replay --session 1 --target http://localhost:4000

Replace 1 with the ID in history. Times are UTC. The default diffquay.db retains recording sessions, not replay reports. Replay defaults to the latest nonempty session and takes a snapshot of the last request ID at startup. Capture order is the order responses were saved.

Use --file session.jsonl on record or replay for the previous file format instead of SQLite. Existing JSONL files are never overwritten or imported automatically. Keep both formats private.

SAVED confirms a write. PASS means no tracked changes. CHANGED lists differences. Redirected output is plain text. Set NO_COLOR=1 to disable color in terminals.

## Scope and privacy

Use trusted local test services and recordings only. GET requests can still have side effects. HTTP loopback targets only, no redirects followed. Requests with bodies or query strings are rejected. Client headers including cookies and authorization are discarded. The recorder returns the original JSON bytes and status with its own headers. Responses must be empty or valid JSON within 2 MiB and 10 seconds.

Each recorded request stores the path, status, elapsed milliseconds and a JSON sample with scalar values cleared. Paths and object keys remain visible. Keep sensitive data out of both. Times are single observations. Replay runs sequentially and stops on errors.

## Offline comparison

Run `diffquay before.json after.json` to compare files. Paths start with $ and use JSON Pointer escaping. Arrays are compared by index over their shared length. Added fields, array length changes and scalar value changes are ignored. Review findings for optional fields.

Exit codes are 0 for no findings, 1 for differences and 2 for errors. Run `go test ./...` and `go vet ./...` to verify.


## Traffic inspector (v0.3 preview)

![Traffic inspector with sample requests](dashboard/preview.png)

Use Node.js 24 and run these commands from the repository root.

    cd dashboard
    npm ci
    npm run build
    npm start

Open http://127.0.0.1:4310 and choose Try demo or record traffic from the repository root. The local server opens ../diffquay.db read-only. Set DIFFQUAY_DB to an absolute file path before startup to use a different store. Keep the server on loopback. No authentication is provided.

The inspector refreshes every two seconds and lists the latest 100 sessions and 200 requests per session. Filters apply to the list. The chart summarizes the full loaded window. Replay remains a CLI operation.
