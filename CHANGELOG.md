# Changelog

## [0.7.0](releases/v0.7.0.md)

- Restrict credentials passed to CLI and PDF subprocesses and check Action bundle paths using the runner platform separator.

- Connect a GitHub repository to CI Report Explorer, sync Actions artifacts while the dashboard is open and track PR regressions against target commits.

- Import portable suite Actions artifacts into CI Report Explorer, filter endpoints and compare outcomes, mean latency, P95 and pass rates across runs.

- Carry policy revisions and endpoint mappings in portable suite v2. Run v1 and v2 bundles without SQLite and review endpoint outcomes in GitHub job summaries and annotations.

- Save named policy revisions in SQLite, restore earlier versions and pin per-request rules to regression suites. Run history preserves applied settings.

- Edit v1 comparison policies in Dashboard Policy Studio with per-endpoint overrides, live JSON validation and local file import and export.

- Share per-endpoint strictness, excluded JSON pointers and limits with `diff --batch --policy`. Inspect resolved settings with `--preview` and download JSON and JUnit artifacts from CI.

- Set per-file change limits in offline batches with `--allow-changes` and export a JUnit test case per snapshot with `--junit`.

## [0.6.0](releases/v0.6.0.md) — 2027-01-01

- Pin workflow dependencies, check Action bundle paths against the checkout and reject malformed saved suite membership.

- Export and import GET suites as JSON, run bundles without a persistent database and integrate checks with the DiffQuay composite GitHub Action.

- Schedule GET suites in a background worker, send opt-in summary webhooks and run saved suites in CI with JSON and JUnit output.

- Track pass rate, mean and P95 latency, set per-run response time limits and export suite comparisons to standalone HTML or PDF.

- Group recorded GET requests in Dashboard suites and compare saved replay outcomes, HTTP status, latency and findings across runs.

- Compare directories of JSON snapshots with `diff --batch`, including portable profile support and per-file JSON results.

## [0.5.0](releases/v0.5.0.md) — 2027-01-01

- Import and export portable JSON profiles, match array indices with wildcards and run threshold-based CI checks with JSON, JUnit and Markdown results.

- Save named comparison profiles per API target in the Traffic inspector. Preview, rename, update, copy or delete profiles without changing previous reports.

- Added strict comparison and JSON Pointer exclusions to session replay, individual reports and the Traffic inspector. Reports retain a snapshot of the applied rules.

- Added an offline `diff` command with optional strict structural checks, repeatable JSON Pointer exclusions and machine-readable output.

## [0.4.0](releases/v0.4.0.md) — 2027-01-01

### Added

- Explore OpenAPI contracts, save revisions in SQLite and validate live local responses against a selected operation.
- Run filtered GET checks in batches. Track compatibility and coverage separately, inspect historical results and export offline HTML or PDF reports.
- Compare contracts in the CLI and check proposed changes in GitHub pull requests.
- Send individual POST, PUT and PATCH requests with confirmation in the dashboard.
- Start the dashboard and two demo services with Docker Compose.
- Package the CLI for Windows x64, Linux x64 and ARM64, and Intel and Apple silicon Macs. Draft releases include SHA-256 checksums.

### Changed

- Mask sensitive request and response data in previews and restrict replay to the recorded method.
- Apply consistent local request checks across dashboard routes. See the [security review](REVIEW.md) for limitations.
- Build with Go 1.26 and update the OpenAPI parser and text dependencies.

## [0.3.0](https://github.com/raufokumus/diffquay/compare/v0.2.0...v0.3.0) — 2027-01-01

- Added a Next.js traffic inspector, sample mode and side-by-side response comparisons.
- Saved replay snapshots and change reports for individual requests.
- Added Go and dashboard CI checks and Windows packaging for version tags.

## [0.2.0](https://github.com/raufokumus/diffquay/tree/v0.2.0) — 2027-01-01

- Introduced HTTP recording and replay with persistent SQLite history.
