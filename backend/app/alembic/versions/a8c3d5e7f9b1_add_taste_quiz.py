"""Add each user's answers to the taste quiz."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "a8c3d5e7f9b1"
down_revision = "f7a2b4c6d8e1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "taste_quiz",
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("color_preference", sa.Text(), nullable=False),
        sa.Column("liked_looks", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column(
            "answered_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("owner_id", name="pk_taste_quiz"),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_taste_quiz_owner_id_user",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "color_preference IN ('all_color', 'mostly_color', 'both', "
            "'mostly_neutral', 'all_neutral')",
            name="ck_taste_quiz_color_preference",
        ),
    )


def downgrade() -> None:
    op.drop_table("taste_quiz")
