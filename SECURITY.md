# Security policy

## Reporting privately

Use [Report a vulnerability](https://github.com/raufokumus/diffquay/security/advisories/new) when GitHub private reporting is enabled. If unavailable, open a [contact request](https://github.com/raufokumus/diffquay/issues/new) titled **Private security contact requested** with only a request for a confidential channel. If issues are disabled, contact a maintainer through an existing private channel or wait until private reporting is available.

Do not post findings, reproduction steps, credentials or recordings in public issues, discussions or pull requests. Once a private channel is available, include the affected version or commit, operating system, setup, expected behavior, observed impact and a minimal synthetic example. Coordinate disclosure with the maintainer.

## Scope

Security reports are welcome for v0.5.0 and v0.6.0. Please indicate whether the issue also occurs on `main`. Older previews have no separate patch branch.

## Operating safely

- Keep the dashboard and recorder on loopback. The application has no user authentication. Avoid public tunnels and shared hosts.
- Use disposable services and synthetic data. Writes can change state even when a response times out. Check the target before retrying.
- Treat SQLite files, backups, contracts and exported reports as sensitive. Masking is heuristic and saved contract text can contain secrets.
- If credentials were exposed, revoke or rotate them and restrict access to affected files. Deleting a row cannot remove copies from backups.
- Verify release checksums before extraction. The CLI archives are unsigned. See the [review](REVIEW.md) for residual risks.

## Automation and CI

- Review imported paths, field keys and ignore rules. Use disposable loopback targets. A scheduled GET can still change state. Stop the scheduler before restoring a database and check saved schedules before restarting.
- Set `DIFFQUAY_WEBHOOK_URL` only for trusted destinations. Treat its entire value as a secret. The receiver gets aggregate metrics and numeric IDs. Delivery is unsigned and does not follow redirects.
- Use a GitHub-hosted runner with read-only repository permissions for untrusted changes. Keep private databases, production credentials and internal APIs away from untrusted workflows. Review and pin the action revision.
- The CLI archives are unsigned. Compare the archive digest with the matching entry in the release's `SHA256SUMS`. See the [release review](REVIEW.md) for remaining limits.
