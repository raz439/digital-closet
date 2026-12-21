"""Add the BE-9 saved looks and calendar tables."""

import sqlalchemy as sa
from alembic import op

revision = "c4d8e1f2a3b5"
down_revision = "7b6e2f4a9c10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "outfit",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("occasion", sa.Text(), nullable=False),
        sa.Column("season", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("name ~ '[^[:space:]]'", name="ck_outfit_name_nonblank"),
        sa.CheckConstraint(
            "occasion IN ('casual', 'work', 'party', 'date', 'travel')",
            name="ck_outfit_occasion",
        ),
        sa.CheckConstraint(
            "updated_at >= created_at", name="ck_outfit_timestamp_order"
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["user.id"], name="fk_outfit_owner_id_user", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_outfit"),
    )
    op.create_index(
        "ix_outfit_owner_created_id",
        "outfit",
        ["owner_id", "created_at", "id"],
        unique=False,
    )
    op.create_table(
        "outfit_item",
        sa.Column("outfit_id", sa.Uuid(), nullable=False),
        sa.Column("clothing_item_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("x", sa.Float(), nullable=False),
        sa.Column("y", sa.Float(), nullable=False),
        sa.Column("scale", sa.Float(), nullable=False),
        sa.Column("rotation", sa.Float(), nullable=False),
        sa.Column("z_index", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "position >= 0", name="ck_outfit_item_position_nonnegative"
        ),
        sa.CheckConstraint("scale > 0", name="ck_outfit_item_scale_positive"),
        sa.ForeignKeyConstraint(
            ["outfit_id"],
            ["outfit.id"],
            name="fk_outfit_item_outfit_id_outfit",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["clothing_item_id"],
            ["clothing_item.id"],
            name="fk_outfit_item_clothing_item_id_clothing_item",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("outfit_id", "clothing_item_id", name="pk_outfit_item"),
    )
    op.create_index(
        "ix_outfit_item_clothing_item_id",
        "outfit_item",
        ["clothing_item_id"],
        unique=False,
    )
    op.create_table(
        "calendar_entry",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("outfit_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["outfit_id"],
            ["outfit.id"],
            name="fk_calendar_entry_outfit_id_outfit",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_calendar_entry"),
        sa.UniqueConstraint(
            "outfit_id", "day", name="uq_calendar_entry_outfit_id_day"
        ),
    )


def downgrade() -> None:
    op.drop_table("calendar_entry")
    op.drop_table("outfit_item")
    op.drop_table("outfit")
