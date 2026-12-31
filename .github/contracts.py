"""Check versioned contracts using Git blobs, without following PR symlinks."""
import html
import os
from pathlib import Path
import subprocess
import sys
import tempfile


def git(*args):
    return subprocess.check_output(["git", *args])


def contracts(ref):
    if not ref:
        return {}
    entries = git("ls-tree", "-rz", ref, "--", "contracts/").split(b"\0")
    files = {}
    for item in filter(None, entries):
        meta, name = item.split(b"\t", 1)
        mode, kind, sha = meta.split()
        if name.lower().endswith((b".yaml", b".yml", b".json")):
            if mode not in (b"100644", b"100755"):
                raise ValueError("Expected a regular contract file")
            files[os.fsdecode(name)] = sha.decode()
    return files


def check(base, head, binary):
    old, new = contracts(base), contracts(head)
    failed = False
    with tempfile.TemporaryDirectory() as directory:
        for name in sorted(old.keys() | new.keys()):
            if name not in new:
                yield False, name, "Contract removed"
                continue
            args = [binary, "spec"]
            for i, files in enumerate((old, new)):
                if name in files:
                    path = Path(directory) / str(i)
                    path.write_bytes(git("cat-file", "blob", files[name]))
                    args.append(str(path))
            run = subprocess.run(args, capture_output=True, timeout=60)
            yield run.returncode == 0, name, (run.stdout + run.stderr).decode(errors="replace")


if __name__ == "__main__":
    base, head, binary = sys.argv[1:]
    summary = ["## API contract compatibility"]
    failed = False
    for ok, name, result in check(base, head, binary):
        failed |= not ok
        status = "PASS" if ok else "FAIL"
        print(status, ascii(name), ascii(result))
        summary.append(f"<pre>{status} {html.escape(name)}\n{html.escape(result[:5000])}</pre>")
    if len(summary) == 1:
        summary.append("No contracts found.")
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as out:
            print("\n".join(summary), file=out)
    sys.exit(int(failed))
