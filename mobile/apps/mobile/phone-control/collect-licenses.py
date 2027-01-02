"""Writes the license files of the Rust crates in `cargo metadata` (standard input) to one file."""
import json
import sys
from pathlib import Path

NAMES = ("LICENSE", "LICENCE", "COPYING", "NOTICE", "COPYRIGHT")

sections = []
for package in sorted(json.load(sys.stdin)["packages"], key=lambda item: (item["name"], item["version"])):
    if package["source"] is None:
        continue  # Device Hub and idevice: their texts are next to this file.
    root = Path(package["manifest_path"]).parent
    texts = [
        path.read_text(encoding="utf-8", errors="replace").strip()
        for path in sorted(root.iterdir())
        if path.is_file() and path.name.upper().startswith(NAMES)
    ]
    title = f'{package["name"]} {package["version"]}: {package["license"] or "see the text"}'
    authors = ", ".join(package["authors"])
    sections.append("\n\n".join(filter(None, [title, authors, *texts])))

if not sections:
    raise SystemExit("cargo metadata has no crates.")
Path(sys.argv[1]).write_text(("\n\n" + "-" * 78 + "\n\n").join(sections) + "\n", encoding="utf-8")
print(f"Wrote the licenses of {len(sections)} Rust crates.")
