from pathlib import Path
from typing import Literal, Self
from urllib.parse import quote

from pydantic import (
    EmailStr,
    Field,
    PostgresDsn,
    computed_field,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[3] / ".env",
        env_ignore_empty=True,
        extra="ignore",
        hide_input_in_errors=True,
    )
    API_V1_STR: str = "/api/v1"
    PROJECT_NAME: str = "Digital Closet"
    SECRET_KEY: str = Field(min_length=32)
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60 * 24 * 8, gt=0)
    FRONTEND_HOST: str = "http://localhost:5173"

    # Compose supplies separate fields, so passwords do not need URL escaping.
    POSTGRES_SERVER: str = "db"
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str = "digital_closet"
    POSTGRES_PASSWORD: str = ""
    POSTGRES_DB: str = "digital_closet"
    DATABASE_URL: PostgresDsn | None = None

    # Private image files; never served directly. Compose mounts a volume here.
    MEDIA_ROOT: Path = Path("/data/media")
    MAX_UPLOAD_BYTES: int = Field(default=15 * 1024 * 1024, gt=0)
    MAX_UPLOAD_PIXELS: int = Field(default=40_000_000, gt=0)
    # Photo pipeline adapter: fake (made-up drafts), ml_server (our ML server) or
    # stages (segmentation, catalog image, attributes: app/stages).
    PIPELINE_ADAPTER: Literal["fake", "ml_server", "stages"] = "fake"
    # Who may upload photos to the pipeline: emails with commas between them, or empty
    # for everyone. Anyone can sign up, and the real stages cost money.
    PHOTO_UPLOAD_EMAILS: str = ""
    # Segmentation stage: fake, or service (ml/garment_extraction).
    SEGMENTATION_STAGE: Literal["fake", "service"] = "fake"
    SEGMENTATION_URL: str = "http://host.docker.internal:8002"
    # For one photo. An outfit takes about a minute, and more while the models load.
    SEGMENTATION_TIMEOUT_SECONDS: float = Field(default=180, gt=0)
    # Catalog image stage: fake, or openrouter (a paid image model, about $0.04 a garment).
    CATALOG_STAGE: Literal["fake", "openrouter"] = "fake"
    OPENROUTER_API_KEY: str = ""
    OPENROUTER_MODEL: str = "bytedance-seed/seedream-5-5"
    # For one garment. The model takes about 20 seconds.
    OPENROUTER_TIMEOUT_SECONDS: float = Field(default=90, gt=0)
    # Attributes stage: fake, or ollama (a vision model on an Ollama server).
    ATTRIBUTES_STAGE: Literal["fake", "ollama"] = "fake"
    OLLAMA_URL: str = ""
    OLLAMA_MODEL: str = "muse-glimmer-1.5:latest"
    # False only for a server inside the university with a self-signed certificate.
    OLLAMA_VERIFY_TLS: bool = True
    # For one garment. The model takes about 10 seconds, more while it loads.
    OLLAMA_TIMEOUT_SECONDS: float = Field(default=90, gt=0)
    FAKE_PIPELINE_SECONDS: float = Field(default=2, ge=0)
    ML_SERVER_URL: str = "http://host.docker.internal:8001"
    # The first TensorFlow prediction on a laptop CPU can be slow.
    ML_SERVER_TIMEOUT_SECONDS: float = Field(default=90, gt=0)

    FIRST_SUPERUSER: EmailStr
    FIRST_SUPERUSER_PASSWORD: str = Field(min_length=8, max_length=128)

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _use_psycopg_driver(cls, value: str | PostgresDsn | None) -> str | None:
        if value is None:
            return None
        database_url = str(value)
        for scheme in ("postgres://", "postgresql://"):
            if database_url.startswith(scheme):
                return database_url.replace(scheme, "postgresql+psycopg://", 1)
        return database_url

    @model_validator(mode="after")
    def _openrouter_needs_a_key(self) -> Self:
        if self.CATALOG_STAGE == "openrouter" and not self.OPENROUTER_API_KEY:
            raise ValueError("CATALOG_STAGE=openrouter needs OPENROUTER_API_KEY")
        return self

    @model_validator(mode="after")
    def _ollama_needs_a_url(self) -> Self:
        if self.ATTRIBUTES_STAGE == "ollama" and not self.OLLAMA_URL:
            raise ValueError("ATTRIBUTES_STAGE=ollama needs OLLAMA_URL")
        return self

    @computed_field  # type: ignore[prop-decorator]
    @property
    def database_uri(self) -> PostgresDsn:
        if self.DATABASE_URL is not None:
            return self.DATABASE_URL
        return PostgresDsn.build(
            scheme="postgresql+psycopg",
            username=quote(self.POSTGRES_USER, safe=""),
            password=quote(self.POSTGRES_PASSWORD, safe=""),
            host=self.POSTGRES_SERVER,
            port=self.POSTGRES_PORT,
            path=self.POSTGRES_DB,
        )

    @model_validator(mode="after")
    def _reject_placeholder_secrets(self) -> Self:
        values = [self.SECRET_KEY, self.FIRST_SUPERUSER_PASSWORD]
        if self.DATABASE_URL is None:
            values.append(self.POSTGRES_PASSWORD)
        else:
            values.extend(host["password"] or "" for host in self.DATABASE_URL.hosts())
        if any(
            not value or value == "changethis" or value.startswith("replace-")
            for value in values
        ):
            raise ValueError("Replace placeholder secrets before starting the backend")
        return self


settings = Settings()  # type: ignore # ty: ignore[unused-ignore-comment]
