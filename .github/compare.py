"""Run a DiffQuay comparison and write JSON, JUnit and a Markdown summary."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET


def compare(binary, baseline, candidate, profile, limit):
    error = {"status": "error", "count": None, "changes": [], "limit": limit}
    if not limit.isascii() or not limit.isdecimal() or len(limit) > 9:
        return {**error, "limit": None}, 2
    limit = int(limit)
    try:
        # Windows TEMP may use a short (8.3) alias for the working directory.
        root = Path.cwd().resolve(strict=True)
        paths = []
        for value in (profile, baseline, candidate):
            path = Path(value).resolve(strict=True)
            if not path.is_relative_to(root) or not path.is_file():
                return error, 2
            paths.append(str(path))
        result = subprocess.run(
            [binary, "diff", "--json", "--profile", *paths],
            capture_output=True, timeout=60, check=False,
        )
        if result.returncode not in (0, 1):
            return error, 2
        data = json.loads(result.stdout)
        count = data["count"]
        if (type(count) is not int or not isinstance(data["changes"], list)
                or count != len(data["changes"]) or result.returncode != int(count > 0)):
            return error, 2
    except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError, RuntimeError):
        return error, 2
    code = int(count > limit)
    return {**data, "limit": limit, "status": "failed" if code else "passed"}, code


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary")
    parser.add_argument("baseline")
    parser.add_argument("candidate")
    parser.add_argument("profile")
    parser.add_argument("--max-changes", default="0")
    args = parser.parse_args()
    report, code = compare(args.binary, args.baseline, args.candidate,
                           args.profile, args.max_changes)
    out = Path("diffquay-results")
    out.mkdir(exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    message = ("Check the executable, input paths, threshold and JSON format." if code == 2
               else f"{report['count']} structural changes, {report['limit']} allowed.")
    summary = f"## DiffQuay · {report['status']}\n\n{message}\n"
    (out / "summary.md").write_text(summary, encoding="utf-8")
    suite = ET.Element("testsuite", name="DiffQuay", tests="1",
                       failures=str(int(code == 1)), errors=str(int(code == 2)))
    case = ET.SubElement(suite, "testcase", name="JSON structure", classname="DiffQuay")
    if code:
        ET.SubElement(case, "failure" if code == 1 else "error", message=message)
    ET.ElementTree(suite).write(out / "junit.xml", encoding="utf-8", xml_declaration=True)
    print(summary)
    return code


if __name__ == "__main__":
    sys.exit(main())
