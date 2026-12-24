import os
import secrets
import tempfile
from collections.abc import Generator

from app.core import config
from tests.utils.database import validate_test_database

# Capture effective development settings before any test overrides or DB imports.
development_url = str(config.settings.database_uri)
test_url = validate_test_database(development_url, os.environ.get("TEST_DATABASE_URL"))
os.environ["DATABASE_URL"] = test_url
os.environ["SECRET_KEY"] = secrets.token_urlsafe(32)
os.environ["FIRST_SUPERUSER"] = "admin@example.com"
os.environ["FIRST_SUPERUSER_PASSWORD"] = secrets.token_urlsafe(24)
os.environ["FRONTEND_HOST"] = "http://localhost:5173"
os.environ["FAKE_PIPELINE_SECONDS"] = "0"
for stage in (
    "PIPELINE_ADAPTER",
    "SEGMENTATION_STAGE",
    "CATALOG_STAGE",
    "ATTRIBUTES_STAGE",
):
    os.environ[stage] = "fake"
os.environ["MEDIA_ROOT"] = tempfile.mkdtemp(prefix="digital-closet-media-")
# Downstream imports must see the test settings, not the captured development ones.
config.settings = config.Settings()


import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlmodel import Session, delete  # noqa: E402

from app.core.db import engine, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from tests.utils.user import authentication_token_from_email  # noqa: E402
from tests.utils.utils import get_superuser_token_headers  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def db() -> Generator[Session]:
    command.upgrade(Config("alembic.ini"), "head")
    with Session(engine) as session:
        init_db(session)
        yield session
        statement = delete(User)
        session.execute(statement)
        session.commit()


@pytest.fixture(scope="module")
def client() -> Generator[TestClient]:
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def superuser_token_headers(client: TestClient) -> dict[str, str]:
    return get_superuser_token_headers(client)


@pytest.fixture(scope="module")
def normal_user_token_headers(client: TestClient, db: Session) -> dict[str, str]:
    return authentication_token_from_email(
        client=client, email="test@example.com", db=db
    )
