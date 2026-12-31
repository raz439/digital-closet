"""Add which clothes a user wears."""

import sqlalchemy as sa
from alembic import op

revision = "f7a2b4c6d8e1"
down_revision = "e6f1a3b5c7d9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user", sa.Column("wears", sa.Text(), nullable=True))
    op.create_check_constraint(
        "ck_user_wears", "user", "wears IN ('womens', 'mens', 'both')"
    )


def downgrade() -> None:
    op.drop_constraint("ck_user_wears", "user", type_="check")
    op.drop_column("user", "wears")
