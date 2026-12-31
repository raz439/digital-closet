"""Add the photos of the My Style tab: daily outfits and looks the user loves."""

import sqlalchemy as sa
from alembic import op

revision = "b9d4e6f8a1c3"
down_revision = "a8c3d5e7f9b1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "style_photo",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("day", sa.Date(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "sent_to_closet", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
        sa.Column("image_path", sa.Text(), nullable=False),
        sa.Column("preview_path", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_style_photo"),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_style_photo_owner_id_user",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("owner_id", "day", name="uq_style_photo_owner_id_day"),
        sa.CheckConstraint(
            "(kind = 'worn' AND day IS NOT NULL) OR (kind = 'loved' AND day IS NULL)",
            name="ck_style_photo_kind_day",
        ),
    )


def downgrade() -> None:
    op.drop_table("style_photo")
