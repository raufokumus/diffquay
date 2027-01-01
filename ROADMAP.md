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
- Repeat `--ignore` with exact JSON Pointer paths. Use `/items/0/id` for a nested key, `~1` for a literal slash and `~0` for a tilde. There are no wildcards. Ignoring one index leaves its parent array's length check active. Ignore the array to suppress both.
- `--json` emits a sorted changes array. Type and length findings include `before` and `after` strings. Exit codes are 0 for no findings, 1 for findings and 2 for invalid input. Errors go to stderr. Field names can be sensitive.
- These flags apply only to offline comparisons. The v0.4.0 downloads predate this command.

## 2. Replay with the same rules — planned

Pass comparison options through CLI session replay and individual reports. Store the active options alongside each new report. Existing reports should open with default settings. Keep HTTP status changes visible even when a JSON path is excluded.

## 3. Dashboard presets — planned

Let users save named comparison rules locally, preview their effect and see which exclusions were applied. Require an explicit choice before applying a preset to another target.

## 4. CI checks — planned

Provide a workflow example that uploads a structured report even on differences. Distinguish a failed comparison from a missing fixture. Cover Windows, Linux and macOS usage before tagging v0.5.0.
