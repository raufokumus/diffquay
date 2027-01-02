"""Build an Action-only source archive from tracked, explicitly selected files."""
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
tracked = set(subprocess.check_output(
    ["git", "ls-files"], cwd=root, text=True
).splitlines())
files = {"action.yml", "LICENSE", "go.mod", "go.sum", "testdata/ci/store.suite.json", "testdata/ci/store.v2.suite.json"}
files.update(f for f in tracked if "/" not in f and f.endswith(".go") and not f.endswith("_test.go"))
for module in ("automation", "child-env", "guard", "policy", "policy-store", "rules", "run-report", "suite-format",
               "suite-summary", "suite-metrics", "suite-runner", "suite-store", "suite-transfer"):
    files.add(f"dashboard/app/{module}.mjs")
if len(sys.argv) != 2 or not files.issubset(tracked):
    raise SystemExit("Pass a new ZIP file path from a complete checkout.")
with ZipFile(sys.argv[1], "x", ZIP_DEFLATED) as archive:
    for name in sorted(files):
        archive.write(root / name, name)
    archive.write(root / ".github/marketplace.md", "README.md")
