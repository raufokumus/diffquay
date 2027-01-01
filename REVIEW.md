# DiffQuay v0.4 preview · Security and code quality review

## Scope

Reviewed the local recorder and replay controls, contract parsing, dashboard API boundaries, SQLite storage, exports, Docker configuration and CI checks. This review covers the repository and local functional tests. It is not a penetration test or an assurance of safe public hosting.

## Findings and changes

| Priority | Finding | Resolution |
| --- | --- | --- |
| High | The previous OpenAPI parser had two known failure modes reachable during contract loading or validation. | Updated kin-openapi from v0.133.0 to v0.154.0. The original Go scan reported [GO-2026-6789](https://pkg.go.dev/vuln/GO-2026-6789) and [GO-2026-6785](https://pkg.go.dev/vuln/GO-2026-6785). |
| Medium | API routes applied different request size and browser origin rules. | Centralized local host, origin, fetch metadata, JSON content type and size checks. Added frame restrictions, no-sniff and no-referrer headers. |
| Medium | Saving an entire API description also saves literal examples and defaults. | Saving requires explicit confirmation. The server validates the file before storing it. Library lists return metadata only. Plaintext storage remains a deliberate local-only limitation. |
| Maintenance | The dependency graph included two advisories for unused x/text packages. | Updated x/text to v0.41.0. Final govulncheck reported no findings. |
| Maintenance | Contract parsing and request checks could drift across handlers. | The explorer and library now use the same Go dispatcher. The dashboard shares request checks. CI runs library and request policy tests, Go module verification and dependency scans. |

## Verified behavior

- The local Go suite, go vet, production Next.js build, nine dashboard tests and production npm audit were exercised. The npm audit reported zero findings at review time.
- The library test closes and reopens a temporary SQLite database, checks duplicate handling, pagination, search and independent revision removal.
- The browser check used temporary data to verify explicit saves, search, download fidelity, reopening after refresh, deletion and rejection of invalid input.

## Remaining risks

- Loopback binding and origin checks do not authenticate local processes. Keep the deployment private. The recorder forwards confirmed test data to its configured origin. An enabled write recorder does not prompt per request.
- The database, backups and downloaded specifications may include real secrets or sensitive metadata. Store sanitized examples only. Removing a row is not secure erasure of backups.
- Masking is heuristic. Review exports before sharing. The portable HTML and PDF files have no access controls.
- Parsing and PDF rendering consume resources. Avoid untrusted workloads or shared deployments without separate isolation, authentication and capacity controls. Dependency checks only cover known advisories at scan time.
