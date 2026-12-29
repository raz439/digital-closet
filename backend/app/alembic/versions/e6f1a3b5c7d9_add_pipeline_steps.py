"""Add the pipeline's steps, for the admin panel."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "e6f1a3b5c7d9"
down_revision = "d5e9f2a3b4c6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "pipeline_step",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("upload_id", sa.Uuid(), nullable=False),
        sa.Column("attempt", sa.Integer(), nullable=False),
        sa.Column("garment", sa.Integer(), nullable=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("model", sa.Text(), nullable=True),
        sa.Column("prompt", sa.Text(), nullable=True),
        sa.Column("answer", sa.Text(), nullable=True),
        sa.Column(
            "input_images",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
        sa.Column(
            "output_images",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("seconds", sa.Float(), nullable=False),
        sa.Column("cost_usd", sa.Float(), nullable=True),
        sa.CheckConstraint("seconds >= 0", name="ck_pipeline_step_seconds_nonnegative"),
        sa.ForeignKeyConstraint(
            ["upload_id"],
            ["upload_photo.id"],
            name="fk_pipeline_step_upload_id_upload_photo",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_pipeline_step"),
    )
    op.create_index(
        "ix_pipeline_step_upload_started",
        "pipeline_step",
        ["upload_id", "started_at"],
    )


def downgrade() -> None:
    op.drop_table("pipeline_step")
