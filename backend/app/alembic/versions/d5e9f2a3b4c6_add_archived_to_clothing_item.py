"""Add the archived flag to clothing items."""

import sqlalchemy as sa
from alembic import op

revision = "d5e9f2a3b4c6"
down_revision = "c4d8e1f2a3b5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "clothing_item",
        sa.Column("archived", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("clothing_item", "archived")
