#!/usr/bin/env bash
set -e

# TEST_DATABASE_URL must name a disposable database ending in _test.
coverage run -m pytest tests/ "$@"
coverage report
coverage html
