"""Add the suggested looks a user said no to."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "c2e4a6b8d0f1"
down_revision = "a1c3e5d7b9f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rejected_look",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("item_ids", postgresql.ARRAY(sa.Uuid()), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("request", sa.Text(), nullable=True),
        sa.Column(
            "rejected_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_rejected_look"),
        sa.UniqueConstraint(
            "owner_id", "item_ids", name="uq_rejected_look_owner_id_item_ids"
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_rejected_look_owner_id_user",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "reason IN ('colors', 'combination', 'piece', 'style')",
            name="ck_rejected_look_reason",
        ),
    )


def downgrade() -> None:
    op.drop_table("rejected_look")
