# DiffQuay v0.5 roadmap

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
