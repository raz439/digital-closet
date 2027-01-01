"""Keep what a draft's image was made from, and every image made for it."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

revision = "a1c3e5d7b9f2"
down_revision = "b9d4e6f8a1c3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "draft_garment",
        sa.Column(
            "image_paths",
            ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
    )
    op.add_column(
        "draft_garment",
        sa.Column("image_number", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column("draft_garment", sa.Column("garment_path", sa.Text(), nullable=True))
    op.add_column(
        "draft_garment", sa.Column("garment_box", ARRAY(sa.Integer()), nullable=True)
    )
    op.add_column("draft_garment", sa.Column("garment_type", sa.Text(), nullable=True))
    op.create_check_constraint(
        "ck_draft_garment_image_number", "draft_garment", "image_number >= 0"
    )


def downgrade() -> None:
    op.drop_constraint("ck_draft_garment_image_number", "draft_garment", type_="check")
    for column in (
        "garment_type",
        "garment_box",
        "garment_path",
        "image_number",
        "image_paths",
    ):
        op.drop_column("draft_garment", column)
