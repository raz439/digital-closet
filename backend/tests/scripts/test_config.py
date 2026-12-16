from urllib.parse import unquote

import pytest
from pydantic import ValidationError
from sqlalchemy.engine import make_url

from app.core.config import Settings, settings


def test_database_fields_escape_password() -> None:
    password = "test@password:/?#%$"
    config = Settings(
        _env_file=None,
        SECRET_KEY=settings.SECRET_KEY,
        FIRST_SUPERUSER=settings.FIRST_SUPERUSER,
        FIRST_SUPERUSER_PASSWORD=settings.FIRST_SUPERUSER_PASSWORD,
        DATABASE_URL=None,
        POSTGRES_SERVER="db",
        POSTGRES_DB="digital_closet",
        POSTGRES_PASSWORD=password,
    )
    uri = make_url(str(config.database_uri))
    assert uri.password == password
    assert uri.host == "db"
    assert uri.database == "digital_closet"


def test_postgresql_driver_normalized() -> None:
    config = Settings(
        _env_file=None,
        SECRET_KEY=settings.SECRET_KEY,
        FIRST_SUPERUSER=settings.FIRST_SUPERUSER,
        FIRST_SUPERUSER_PASSWORD=settings.FIRST_SUPERUSER_PASSWORD,
        DATABASE_URL="postgresql://test:password@localhost/example_test",
    )
    assert config.database_uri.scheme == "postgresql+psycopg"
    assert unquote(config.database_uri.hosts()[0]["password"]) == "password"


def test_placeholder_secret_rejected() -> None:
    with pytest.raises(ValidationError, match="Replace placeholder secrets"):
        Settings(
            _env_file=None,
            SECRET_KEY="replace-with-a-random-secret-of-at-least-32-characters",
            FIRST_SUPERUSER=settings.FIRST_SUPERUSER,
            FIRST_SUPERUSER_PASSWORD=settings.FIRST_SUPERUSER_PASSWORD,
        )
