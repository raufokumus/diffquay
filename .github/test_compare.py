"""Integration checks for the CI gate, using the compiled CLI."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET


binary = Path(sys.argv[1]).resolve(strict=True)
script = Path(__file__).with_name("compare.py").resolve()
with tempfile.TemporaryDirectory() as tmp:
    directory = Path(tmp)
    for path in Path("testdata/ci").glob("*.json"):
        shutil.copy(path, directory)
    for candidate, limit, expected, count in [
        ("candidate.json", "0", 0, 0),
        ("breaking.json", "0", 1, 2),
        ("breaking.json", "2", 0, 2),
        ("missing.json", "0", 2, None),
        ("candidate.json", "-1", 2, None),
    ]:
        result = subprocess.run(
            [sys.executable, script, binary, "baseline.json", candidate,
             "orders.json", "--max-changes=" + limit],
            cwd=tmp, check=False,
        )
        out = directory / "diffquay-results"
        report = json.loads((out / "report.json").read_text(encoding="utf-8"))
        suite = ET.parse(out / "junit.xml").getroot()
        assert result.returncode == expected, (result.returncode, expected)
        assert report["count"] == count
        assert report["status"] == ["passed", "failed", "error"][expected]
        assert suite.get("failures") == str(int(expected == 1))
        assert suite.get("errors") == str(int(expected == 2))
        assert report["status"] in (out / "summary.md").read_text(encoding="utf-8")
