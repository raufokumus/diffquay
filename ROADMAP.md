# DiffQuay v0.7 roadmap

## CI reporting and review

1. **Available on main** — [Set per-file limits and write JUnit results](README.md#batch-checks-in-ci) for offline snapshot directories.
2. **Available on main** — [Share a versioned JSON policy](README.md#shared-endpoint-policies) with defaults, endpoint rules, path validation and a CI preview.
3. **Available on main** — Edit, preview, import and export endpoint policies in Dashboard Policy Studio.
4. **Available on main** — Save policy revisions in SQLite and pin them to recorded requests in Regression Suites.
5. **Available on main** — Run [portable suites v2](README.md#portable-suites) with embedded policies, database-free CI and detailed GitHub check summaries.
6. **Available on main** — [Compare CI suite reports](README.md#ci-report-explorer) from Actions artifacts with path filters and performance trends.
7. **Available on main** — [Sync GitHub Actions reports](README.md#github-actions-sync) and compare branches, commits and PR regressions.
8. **Planned** — Add a directory comparison mode to the GitHub Action. Include failed files and allowed changes in the job summary.
9. **Planned** — Open a batch JSON report in the Dashboard and filter by outcome, file and change type without uploading response bodies.

## Shipped in v0.6

### Regression suites

1. **Available on main** — Compare two snapshot directories offline with one shared profile. Run `diff --batch` locally or in a CI job.
2. **Available on main** — Group saved GET recordings in [Suites](README.md#regression-suites), review the target and replay sequentially.
3. **Available on main** — Save results in SQLite and compare any two of the latest 30 runs.
4. **Available on main** — [Schedule suites](README.md#schedule-a-suite), deliver webhook summaries and run saved groups in CI with JUnit output.
5. **Available on main** — [Share JSON suites](README.md#portable-suites) and run them in other repositories using the [GitHub Action](action.yml).

### Try a batch from a source build

```sh
go build -o diffquay .
./diffquay diff --batch --json --profile testdata/ci/orders.json testdata/batch/before testdata/batch/after
```

Expect one finding in `orders.json` and a pass in `users.json`. The profile ignores changing ID types under `/items/*/id`. The quantity type change still fails the run.

Use dedicated snapshot directories. Files ending in lowercase `.json` are paired recursively by exact relative path. Each added or removed file counts once in every mode. Matched files use the usual comparison rules. The output includes file names and field paths, which can be sensitive. Keep profiles outside the snapshot directories.

With default limits, exit codes are 0 for a clean run, 1 for findings and 2 for input or output errors. Invalid JSON on either side, even in an unmatched file, stops the run without a partial report. Two directories with no snapshots also return 2. Directory symlinks are skipped and symlinked JSON files are rejected.

# Shipped in v0.5

## 1. Configurable offline comparisons — implemented on main

Use `diff` to choose which structural changes matter. Keep existing replay and two-file defaults unchanged. Reports expose paths and structural metadata without scalar values.

```sh
go build -o diffquay .
./diffquay diff --strict --ignore /balance --json before.json after.json
```

On Windows build `diffquay.exe` and use `.\diffquay.exe`. The example exits with 1 because two findings remain.

```json
{"changes":[{"path":"$/full_name","change":"added"},{"path":"$/name","change":"removed"}],"count":2}
```

- Default comparison detects removed keys and changed types. `--strict` also flags added keys and array length changes. Both modes ignore scalar value changes and compare arrays by shared index.
- Repeat `--ignore` with JSON Pointer paths. Use `/items/0/id` for a nested key, `~1` for a literal slash and `~0` for a tilde. Use `/items/*/id` to skip identifiers across an array. Ignoring one index leaves its parent array's length check active. Ignore the array to suppress both.
- `--json` emits a sorted changes array. Type and length findings include `before` and `after` strings. Exit codes are 0 for no findings, 1 for findings and 2 for invalid input. Errors go to stderr. Field names can be sensitive.
- The JSON output flag applies only to offline comparisons. The v0.4.0 downloads predate this command.

## 2. Replay with the same rules — implemented on main

Use [replay rules](README.md#replay-rules) in the CLI or Traffic inspector. Each new report stores the rules used. Existing reports open with default settings. Status and body presence checks always run.

## 3. Dashboard presets — implemented on main

[Comparison profiles](README.md#comparison-profiles) store named rules in SQLite for each local API origin. Preview and apply a profile, update it, or copy it to another target.

## 4. CI checks and portable profiles — implemented on main

Share [portable profiles](README.md#portable-profiles-and-array-wildcards) between the dashboard, CLI and [CI gate](README.md#json-comparison-in-ci). Cross-platform release verification remains a separate step.
