import os
import subprocess
import sys

import pytest

from tests.utils.database import validate_test_database


@pytest.mark.parametrize("use_database_url", [True, False])
@pytest.mark.parametrize(
    "test_url",
    [
        "postgresql+psycopg://other:other-password@localhost/shared_test",
        "postgres://other:other-password@LOCALHOST.:5432/shared_test",
        "postgresql://other:other-password@127.0.0.1/shared_test",
        "postgresql://other:other-password@localhost/shared%5Ftest",
        "postgresql://other:other-password@elsewhere/unused_test?host=localhost&port=5432&dbname=shared_test",
        "postgresql://other:other-password@localhost/not_disposable",
        "postgresql://other:other-password@localhost/unused_test?dbname=shared",
        "not-a-url",
        "",
    ],
    ids=[
        "credentials",
        "host-and-port-format",
        "loopback-alias",
        "url-encoding",
        "query-overrides",
        "missing-suffix",
        "query-suffix",
        "malformed",
        "missing",
    ],
)
def test_unsafe_database_is_rejected_before_database_setup(
    use_database_url: bool, test_url: str
) -> None:
    # A fresh process checks the real conftest import, before fixtures can run.
    env = dict(
        os.environ,
        DATABASE_URL=(
            "postgresql://developer:dev-password@localhost:5432/shared_test"
            if use_database_url
            else ""
        ),
        POSTGRES_SERVER="localhost",
        POSTGRES_PORT="5432",
        POSTGRES_USER="developer",
        POSTGRES_PASSWORD="dev-password",
        POSTGRES_DB="shared_test",
        TEST_DATABASE_URL=test_url,
    )
    result = subprocess.run(
        [
            sys.executable,
            "-c",
            """
import sys
from unittest.mock import patch
with patch('sqlmodel.create_engine', side_effect=AssertionError('Database setup reached')):
    try:
        import tests.conftest
    except RuntimeError as exc:
        assert 'disposable' in str(exc)
        assert 'app.core.db' not in sys.modules
    else:
        raise AssertionError('Unsafe database accepted')
""",
        ],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize(
    "test_url",
    [
        "postgresql://other:password@localhost/different_test",
        "postgresql://other:password@localhost:5433/shared_test",
        "postgresql://other:password@192.0.2.2/shared_test",
    ],
    ids=["different-name", "different-port", "different-host"],
)
def test_distinct_database_targets_are_allowed(test_url: str) -> None:
    assert (
        validate_test_database(
            "postgresql://developer:password@192.0.2.1/shared_test", test_url
        )
        == test_url
    )


@pytest.mark.parametrize(
    "test_url",
    [
        "sqlite:///disposable_test",
        "postgresql://user:password@localhost/shared_test?service=unverified",
        "postgresql://user:password@localhost/shared_test?host=/tmp",
        "postgresql://user:password@localhost/shared_test?hostaddr=127.0.0.1",
        "postgresql://user:password@localhost/shared_test?host=localhost,elsewhere",
    ],
    ids=["not-postgresql", "service", "socket", "hostaddr", "multiple-hosts"],
)
def test_ambiguous_or_alias_targets_are_rejected(test_url: str) -> None:
    with pytest.raises(RuntimeError, match="separate disposable"):
        validate_test_database(
            "postgresql://user:password@localhost/shared_test", test_url
        )
