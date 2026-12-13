#! /usr/bin/env bash

set -euo pipefail

# Run migrations
alembic upgrade head

# Create initial data in DB
python -m app.initial_data
