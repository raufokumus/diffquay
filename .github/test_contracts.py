"""Exercise the PR checker against a temporary Git repository."""
from pathlib import Path
from contextlib import chdir
import os
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
binary = Path(sys.argv[1]).resolve()


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def check(expected):
    git("add", "-A")
    result = subprocess.run(
        [sys.executable, root / ".github/contracts.py", base, git("write-tree"), binary]
    )
    if result.returncode != expected:
        raise SystemExit(f"Expected {expected}, got {result.returncode}")


with tempfile.TemporaryDirectory() as tmp, chdir(tmp):
    os.environ.pop("GITHUB_STEP_SUMMARY", None)
    git("init", "-q")
    path = Path("contracts/api.yaml")
    path.parent.mkdir()
    path.write_bytes((root / "testdata/baseline.yaml").read_bytes())
    git("add", "-A")
    base = git("write-tree")
    check(0)
    path.write_bytes((root / "testdata/breaking.json").read_bytes())
    check(1)
    path.write_text("invalid")
    check(1)
    path.unlink()
    check(1)

