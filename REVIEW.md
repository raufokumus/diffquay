# DiffQuay v0.7.0 security and regression review

## Scope and evidence

This source review covers the local replay engine, dashboard routes, portable suite format, SQLite scheduler and reports, outbound notifications, container configuration and GitHub workflows. Evidence comes from code inspection, dependency checks and controlled tests using synthetic data. This is an internal release review. It does not establish suitability for public hosting.

| Area | Review and changes | Regression evidence |
| --- | --- | --- |
| Local access | The dashboard checks host, origin, fetch metadata, content type and request size. The Go client permits loopback and stops at redirects. | [Request guard](dashboard/guard.test.mjs), [HTTP tests](http_test.go) |
| Imported data | Imports require a separate target and GET-only baselines. Scalar values become placeholders. Limits include 20 requests, 1 MiB and 64 nesting levels. Missing body and JSON null remain distinct. | [Transfer tests](dashboard/suite-transfer.test.mjs) |
| Replay | Reject empty, oversized, duplicate or invalid saved memberships before claiming a run. Check the recorded status along with path, session and date. A missing recording yields an error. | [Suite tests](dashboard/suites.test.mjs), [packaged CLI tests](.github/release-test.mjs) |
| Scheduling and delivery | SQLite leases coordinate worker, browser and CI runs. The replay subprocess no longer inherits the webhook URL. Delivery is opt-in, has a five-second timeout, rejects redirects and omits paths and bodies. | [Automation tests](dashboard/automation.test.mjs) |
| Reporting | HTML encodes dynamic text. The PDF renderer runs offline with JavaScript disabled. The selected baseline must belong to the same suite. | [Report tests](dashboard/suite-metrics.test.mjs), [export tests](dashboard/export.test.mjs) |
| Supply chain | External actions in workflows and the composite Action use exact revisions. The Action checks the resolved bundle path against the checkout. Draft publication permissions are scoped to a dedicated job. | [Suite smoke workflow](.github/workflows/suite.yml), [package workflow](.github/workflows/verify.yml) |

## v0.7 controls

- [Portable replay](portable_report_test.go) accepts structural GET baselines on loopback. Versioned policies have explicit mappings and immutable local revisions. [Transfer tests](dashboard/suite-transfer.test.mjs) cover malformed input and conflicts. [Runner tests](.github/release-test.mjs) exercise v1 and v2 with Node SQLite disabled.
- [GitHub sync](dashboard/github-sync.test.mjs) validates repository and artifact identifiers, limits response size, separates authenticated API calls from signed downloads and checks run metadata. [CI imports](dashboard/ci-report.test.mjs) reject ambiguous archives and inconsistent totals. Reports are not signed. A trusted repository and an independently reviewed workflow are still required.
- [Subprocess tests](dashboard/child-env.test.mjs) check case-insensitive removal of dashboard, webhook and common CI credentials from the environment passed to the CLI and PDF browser. This is defense in depth. Do not run untrusted executables.

## Release checks

- Windows local run with Go 1.27.5 and Node 24. Module verification, three shuffled Go test runs, Go vet, the Dashboard tests, the production build and the CLI compatibility tests passed. Go statement coverage was 82.0%.
- Local govulncheck and npm audit reported no findings at review time. These checks cover known dependency issues within their respective scopes. They do not cover every OS package in the Docker image.
- The browser walkthrough reviews local sample reports and isolates changes over budget. The Linux CI job also runs Go's race detector.
- Check the GitHub jobs for native archive tests on Windows x64, Linux x64 and macOS ARM64. Linux ARM64 and macOS Intel archives receive cross-build and metadata checks only.

## Remaining risks

The dashboard has no user authentication. Keep it on loopback. SQLite and exports are plaintext. Paths and keys may identify people or contain secrets. Only use trusted databases, bundles and APIs. GET requests can have side effects. A restored database can resume schedules. A crashed run can hold its lease for ten minutes. Webhook deliveries are unsigned and have no retries. Control access to the receiver and its URL. Release checksums are distributed with unsigned binaries. Go and container base image versions still follow upstream tags.

---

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
