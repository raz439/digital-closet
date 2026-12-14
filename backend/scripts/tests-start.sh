#!/usr/bin/env bash
set -e

# Container convenience wrapper: use a separate, pre-created test database.
# Do not enable shell tracing here: the URL contains a password.
if [ -z "${TEST_DATABASE_URL:-}" ]; then
    TEST_DATABASE_URL=$(python - <<'PY'
from app.core.config import settings
from sqlalchemy.engine import make_url
print(make_url(str(settings.database_uri)).set(database="digital_closet_test").render_as_string(hide_password=False))
PY
    )
    export TEST_DATABASE_URL
fi
bash scripts/test.sh "$@"
