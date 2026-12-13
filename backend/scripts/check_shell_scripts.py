"""Check backend shell script bytes without requiring dependencies or a database."""

import sys
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    scripts: list[Path] = []
    for directory, subdirectories, files in root.walk():
        subdirectories[:] = [
            name
            for name in subdirectories
            if name not in {".venv", ".git", "__pycache__"}
        ]
        scripts.extend(directory / name for name in files if name.endswith(".sh"))

    invalid = sorted(path for path in scripts if b"\r" in path.read_bytes())
    if invalid:
        paths = "\n".join(str(path.relative_to(root)) for path in invalid)
        sys.exit(f"Shell scripts must use LF line endings; found CR bytes in:\n{paths}")
    sys.stdout.write(f"LF line endings verified for {len(scripts)} shell scripts.\n")


if __name__ == "__main__":
    main()
