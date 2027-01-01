# Contributing to DiffQuay

Start with the [quick start](README.md#quick-start) to see the expected behavior. For a security concern, use [private reporting](SECURITY.md) before sharing details.

## Make a change

1. Branch from `main`. For a broad change, describe the use case and expected behavior in an issue first.
2. Install Go 1.26 and Node.js 24. Follow the [native setup](README.md#native-setup) to build the CLI. Rebuild it after Go changes so the dashboard runs the current code.
3. Use `node demo.cjs` for disposable local endpoints. Set `DIFFQUAY_DB` to an absolute path in a temporary directory for manual dashboard tests. Keep real captures, credentials and customer contracts out of fixtures and screenshots.
4. Add a regression test close to the behavior. Go tests belong in `*_test.go` and dashboard tests in `dashboard/*.test.mjs`. Format changed Go files with `gofmt`.

## Check your branch

From the repository root, run the same core checks as CI.

```sh
go mod verify
go test ./...
go vet ./...
cd dashboard
npm ci
node --test batch.test.mjs store.test.mjs export.test.mjs privacy.test.mjs library.test.mjs rules.test.mjs profiles.test.mjs
npm run build
```

For contract changes, review [compatibility rules](README.md#contract-checks) and explain intentional breaks. Check that skipped operations stay distinct from failures. For changes to writes, verify confirmation and method matching against disposable services only.

## Open a pull request

Explain the problem, what changed and how you tested it. Include sanitized before and after screenshots for UI work. Call out storage, privacy or compatibility changes and update the relevant docs. Keep unrelated formatting changes out of the diff.

Submit only work you have permission to share under the [MIT license](LICENSE). Identify third-party material and preserve its notices.
