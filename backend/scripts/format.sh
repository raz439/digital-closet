#!/usr/bin/env bash
set -e

ruff check app tests --fix
ruff format app tests
