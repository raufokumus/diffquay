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

## v0.4.0 pre-launch review

Reviewed the release candidate at `4243624` and the documentation and CI changes in this pass.

- All six dashboard API route modules use the shared request guard. The Go HTTP client normalizes localhost, requires loopback and stops at redirects. Compose publishes the dashboard on IPv4 loopback.
- PDF rendering runs offline with page JavaScript disabled. The README demo used a separate temporary database and synthetic responses. The captured frames show a temporary local port.
- Checked reachable history for common private key headers, classic GitHub token and AWS access key patterns, and filenames associated with databases, environment files and private keys. No matches were found in that limited check. This does not cover arbitrary secrets, forks or previously downloaded artifacts.
- Added ignore rules for common private key containers. Disabled checkout credential persistence in the verification job. Only the draft job requests repository write access, and it depends on successful verification and packaging on a main-branch push.
- CI checks production npm advisories at high severity and above, Go modules, reachable Go advisories, tests and the dashboard build. Review the checks for the exact release commit before publication.

### Publication checklist

- Confirm the draft points to the intended source revision and that redistributed binaries carry applicable license notices. Compare the downloaded archives against `SHA256SUMS`.
- When the repository becomes public, enable [private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository) and verify the contact path in [SECURITY.md](SECURITY.md).
- Keep the application local even if the source becomes public.

### Dependency follow-up

The Linux scan flagged [GO-2026-5024](https://pkg.go.dev/vuln/GO-2026-5024) at module level in `golang.org/x/sys` v0.22.0. Neither the affected Windows package nor the vulnerable function appeared in the Linux call graph. The Windows source scan reported no findings. Updated the indirect dependency to v0.44.0 and included the MIT license with each CLI archive.
