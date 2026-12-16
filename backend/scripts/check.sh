#!/usr/bin/env bash
set -euo pipefail

# Every backend check, stopping at the first failure. CI runs this same script.
# Lint: line endings, mypy, ty, Ruff lint and format.
bash scripts/lint.sh
# Tests on the disposable _test database; they include the migration drift check.
bash scripts/tests-start.sh
