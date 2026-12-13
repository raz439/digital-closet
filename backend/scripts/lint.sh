#!/usr/bin/env bash
set -e

python scripts/check_shell_scripts.py
mypy app
ty check app
ruff check app tests
ruff format app tests --check
