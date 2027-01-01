from alembic import command
from alembic.config import Config
from sqlalchemy import inspect
from sqlmodel import Session


def test_migrations_match_user_model(db: Session) -> None:
    inspector = inspect(db.get_bind())
    assert set(inspector.get_table_names()) == {
        "alembic_version",
        "user",
        "upload_photo",
        "processing_job",
        "draft_garment",
        "clothing_item",
        "outfit",
        "outfit_item",
        "calendar_entry",
        "pipeline_step",
        "taste_quiz",
        "style_photo",
        "rejected_look",
    }
    assert inspector.get_pk_constraint("user")["constrained_columns"] == ["id"]
    assert any(
        index["unique"] and index["column_names"] == ["email"]
        for index in inspector.get_indexes("user")
    )
    command.check(Config("alembic.ini"))
