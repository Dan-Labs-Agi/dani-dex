"""Summarise a biome JSON report. Temporary: deleted with the lint-report workflow."""

import collections
import json
import os
import sys


def find_file(node):
    if isinstance(node, dict):
        if isinstance(node.get("file"), str):
            return node["file"]
        # biome writes location.path as a plain string, not as {file: ...}
        if isinstance(node.get("path"), str):
            return node["path"]
        for value in node.values():
            found = find_file(value)
            if found:
                return found
    elif isinstance(node, list):
        for value in node:
            found = find_file(value)
            if found:
                return found
    return None


def find_category(node):
    if isinstance(node, dict):
        for key in ("category", "rule", "ruleId", "code"):
            if isinstance(node.get(key), str):
                return node[key]
        for value in node.values():
            found = find_category(value)
            if found:
                return found
    elif isinstance(node, list):
        for value in node:
            found = find_category(value)
            if found:
                return found
    return None


def direct_category(node):
    for key in ("category", "rule", "ruleId", "code"):
        if isinstance(node.get(key), str):
            return node[key]
    return None


def collect(node, out):
    """Pull every diagnostic-shaped dict out of whatever biome produced."""
    if isinstance(node, dict):
        if direct_category(node) and find_file(node):
            out.append(node)
            return
        for value in node.values():
            collect(value, out)
    elif isinstance(node, list):
        for value in node:
            collect(value, out)


def main(path="lint-report.json"):
    data = json.load(open(path))
    diagnostics = []
    collect(data, diagnostics)

    def is_bundle(path):
        return "resources/hermes-prebuilt" in (path or "")

    first_party = [d for d in diagnostics if not is_bundle(find_file(d))]
    bundle = [d for d in diagnostics if is_bundle(find_file(d))]

    by_rule = collections.Counter()
    by_file = collections.Counter()
    by_severity = collections.Counter()
    for diagnostic in first_party:
        by_rule[direct_category(diagnostic)] += 1
        by_file[find_file(diagnostic)] += 1
        severity = diagnostic.get("severity")
        by_severity[str(severity)] += 1

    lines = [
        f"first-party diagnostics: {len(first_party)}",
        f"first-party files with diagnostics: {len(by_file)}",
        f"prebuilt-bundle diagnostics (resources/hermes-prebuilt): {len(bundle)}",
        f"all diagnostics in the report: {len(diagnostics)}",
        f"top-level JSON shape: {type(data).__name__} with keys {sorted(data) if isinstance(data, dict) else 'n/a'}",
        "",
        "by severity:",
    ]
    lines += [f"  {key}: {value}" for key, value in by_severity.most_common()]
    lines += ["", "by rule:"]
    lines += [f"  {key}: {value}" for key, value in by_rule.most_common()]
    lines += ["", "by file:"]
    lines += [f"  {value}\t{key}" for key, value in by_file.most_common()]

    text = "\n".join(lines) + "\n"
    with open("lint-summary.txt", "w") as handle:
        handle.write(text)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a") as handle:
            handle.write("```\n" + text + "```\n")
    print(text)
    if not diagnostics:
        print("no diagnostics parsed; first 800 characters of the report:")
        print(json.dumps(data)[:800])


if __name__ == "__main__":
    main(*sys.argv[1:])
