"""Add the BE-2 closet tables and database approval guards."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "7b6e2f4a9c10"
down_revision = "e2412789c190"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "upload_photo",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("original_file_path", sa.Text(), nullable=False),
        sa.Column("original_filename", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "original_file_path ~ '[^[:space:]]'",
            name="ck_upload_photo_original_file_path_nonblank",
        ),
        sa.CheckConstraint(
            "original_filename ~ '[^[:space:]]'",
            name="ck_upload_photo_original_filename_nonblank",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_upload_photo_owner_id_user",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_upload_photo"),
        sa.UniqueConstraint("id", "owner_id", name="uq_upload_photo_id_owner_id"),
    )
    op.create_index(
        "ix_upload_photo_owner_created_id",
        "upload_photo",
        ["owner_id", "created_at", "id"],
        unique=False,
    )
    op.create_table(
        "processing_job",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("upload_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.Text(), server_default="queued", nullable=False),
        sa.Column("step", sa.Text(), nullable=True),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "(status = 'queued' AND attempts < 3) OR (status <> 'queued' AND attempts >= 1)",
            name="ck_processing_job_attempts_status",
        ),
        sa.CheckConstraint(
            "(status = 'queued' AND started_at IS NULL AND finished_at IS NULL) OR (status = 'processing' AND started_at IS NOT NULL AND finished_at IS NULL) OR (status IN ('ready_for_review', 'failed') AND started_at IS NOT NULL AND finished_at IS NOT NULL)",
            name="ck_processing_job_timestamps_status",
        ),
        sa.CheckConstraint(
            "status IN ('queued', 'processing', 'ready_for_review', 'failed')",
            name="ck_processing_job_status",
        ),
        sa.CheckConstraint(
            "attempts BETWEEN 0 AND 3", name="ck_processing_job_attempts_range"
        ),
        sa.CheckConstraint(
            "finished_at >= started_at", name="ck_processing_job_timestamp_order"
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_processing_job_owner_id_user",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["upload_id", "owner_id"],
            ["upload_photo.id", "upload_photo.owner_id"],
            name="fk_processing_job_upload_owner_upload_photo",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_processing_job"),
        sa.UniqueConstraint("upload_id", name="uq_processing_job_upload_id"),
    )
    op.create_index(
        "ix_processing_job_owner_status",
        "processing_job",
        ["owner_id", "status"],
        unique=False,
    )
    op.create_index(
        "ix_processing_job_processing_started_id",
        "processing_job",
        ["started_at", "id"],
        unique=False,
        postgresql_where=sa.text("status = 'processing'"),
    )
    op.create_index(
        "ix_processing_job_queued_id",
        "processing_job",
        ["id"],
        unique=False,
        postgresql_where=sa.text("status = 'queued'"),
    )
    op.create_table(
        "draft_garment",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("upload_id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column(
            "predicted",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("model_version", sa.Text(), nullable=False),
        sa.Column(
            "edited_values",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("cutout_path", sa.Text(), nullable=True),
        sa.Column("review_state", sa.Text(), server_default="pending", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "cutout_path IS NULL OR cutout_path ~ '[^[:space:]]'",
            name="ck_draft_garment_cutout_path_nonblank",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(edited_values) = 'object'",
            name="ck_draft_garment_edited_values_object",
        ),
        sa.CheckConstraint(
            "jsonb_typeof(predicted) = 'object'",
            name="ck_draft_garment_predicted_object",
        ),
        sa.CheckConstraint(
            "model_version ~ '[^[:space:]]'",
            name="ck_draft_garment_model_version_nonblank",
        ),
        sa.CheckConstraint(
            "review_state IN ('pending', 'approved', 'rejected')",
            name="ck_draft_garment_review_state",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_draft_garment_owner_id_user",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["upload_id", "owner_id"],
            ["upload_photo.id", "upload_photo.owner_id"],
            name="fk_draft_garment_upload_owner_upload_photo",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_draft_garment"),
        sa.UniqueConstraint("id", "owner_id", name="uq_draft_garment_id_owner_id"),
    )
    op.create_index(
        "ix_draft_garment_owner_review_created_id",
        "draft_garment",
        ["owner_id", "review_state", "created_at", "id"],
        unique=False,
    )
    op.create_index(
        "ix_draft_garment_upload_owner",
        "draft_garment",
        ["upload_id", "owner_id"],
        unique=False,
    )
    op.create_table(
        "clothing_item",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("type", sa.Text(), nullable=True),
        sa.Column(
            "colors",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
        sa.Column(
            "styles",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
        sa.Column(
            "seasons",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
        sa.Column(
            "details",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("favorite", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("brand", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "image_paths",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("source_draft_id", sa.Uuid(), nullable=True),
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
        sa.CheckConstraint(
            "category ~ '[^[:space:]]'", name="ck_clothing_item_category_nonblank"
        ),
        sa.CheckConstraint(
            "jsonb_typeof(details) = 'object'", name="ck_clothing_item_details_object"
        ),
        sa.CheckConstraint(
            "jsonb_typeof(image_paths) = 'object'",
            name="ck_clothing_item_image_paths_object",
        ),
        sa.CheckConstraint(
            "name ~ '[^[:space:]]'", name="ck_clothing_item_name_nonblank"
        ),
        sa.CheckConstraint(
            "type IS NULL OR type ~ '[^[:space:]]'",
            name="ck_clothing_item_type_nonblank",
        ),
        sa.CheckConstraint(
            "CASE WHEN cardinality(colors) = 0 THEN true WHEN array_ndims(colors) = 1 THEN array_position(colors, NULL) IS NULL ELSE false END",
            name="ck_clothing_item_colors_array",
        ),
        sa.CheckConstraint(
            "CASE WHEN cardinality(seasons) = 0 THEN true WHEN array_ndims(seasons) = 1 THEN array_position(seasons, NULL) IS NULL ELSE false END",
            name="ck_clothing_item_seasons_array",
        ),
        sa.CheckConstraint(
            "CASE WHEN cardinality(styles) = 0 THEN true WHEN array_ndims(styles) = 1 THEN array_position(styles, NULL) IS NULL ELSE false END",
            name="ck_clothing_item_styles_array",
        ),
        sa.CheckConstraint(
            "updated_at >= created_at", name="ck_clothing_item_timestamp_order"
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_clothing_item_owner_id_user",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["source_draft_id", "owner_id"],
            ["draft_garment.id", "draft_garment.owner_id"],
            name="fk_clothing_item_source_draft_owner_draft_garment",
            ondelete="SET NULL (source_draft_id)",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_clothing_item"),
        sa.UniqueConstraint("source_draft_id", name="uq_clothing_item_source_draft_id"),
    )
    op.create_index(
        "ix_clothing_item_owner_category_type",
        "clothing_item",
        ["owner_id", "category", "type"],
        unique=False,
    )
    op.create_index(
        "ix_clothing_item_owner_created_id",
        "clothing_item",
        ["owner_id", "created_at", "id"],
        unique=False,
    )

    op.execute("""
        CREATE FUNCTION public.guard_draft_garment_review() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
        BEGIN
            IF TG_OP = 'INSERT' THEN
                IF NEW.review_state = 'pending' THEN
                    RETURN NEW;
                END IF;
            ELSE
                IF NEW.review_state IS NOT DISTINCT FROM OLD.review_state
                   OR (OLD.review_state = 'pending'
                       AND NEW.review_state IN ('approved', 'rejected')) THEN
                    RETURN NEW;
                END IF;
            END IF;
            RAISE EXCEPTION USING
                ERRCODE = '23514',
                CONSTRAINT = 'ck_draft_garment_review_transition',
                MESSAGE = 'Drafts must start pending; approved and rejected are terminal';
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER trg_draft_garment_review
        BEFORE INSERT OR UPDATE ON public.draft_garment
        FOR EACH ROW EXECUTE FUNCTION public.guard_draft_garment_review()
    """)
    op.execute("""
        CREATE FUNCTION public.guard_clothing_item_source() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
        DECLARE
            source_state text;
        BEGIN
            IF TG_OP = 'UPDATE'
               AND NEW.source_draft_id IS DISTINCT FROM OLD.source_draft_id THEN
                -- FK SET NULL runs after the source row has been deleted. Check
                -- the actual source's absence, never trigger depth or a client flag.
                IF OLD.source_draft_id IS NOT NULL
                   AND NEW.source_draft_id IS NULL
                   AND NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id
                   AND NOT EXISTS (
                       SELECT 1 FROM public.draft_garment
                       WHERE id = OLD.source_draft_id
                   ) THEN
                    RETURN NEW;
                END IF;
                RAISE EXCEPTION USING
                    ERRCODE = '23514',
                    CONSTRAINT = 'ck_clothing_item_source_provenance',
                    MESSAGE = 'An existing clothing item cannot change its source draft';
            END IF;

            IF NEW.source_draft_id IS NULL THEN
                RETURN NEW;
            END IF;

            -- FOR SHARE also blocks non-key review-state updates. FOR KEY SHARE
            -- alone would not serialize this check with concurrent approval.
            SELECT review_state INTO source_state
            FROM public.draft_garment
            WHERE id = NEW.source_draft_id AND owner_id = NEW.owner_id
            FOR SHARE;
            IF NOT FOUND THEN
                RAISE EXCEPTION USING
                    ERRCODE = '23503',
                    CONSTRAINT = 'fk_clothing_item_source_draft_owner_draft_garment',
                    MESSAGE = 'Source draft must exist and belong to the item owner';
            END IF;
            IF source_state <> 'approved' THEN
                RAISE EXCEPTION USING
                    ERRCODE = '23514',
                    CONSTRAINT = 'ck_clothing_item_source_approved',
                    MESSAGE = 'Source draft must be approved';
            END IF;
            RETURN NEW;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER trg_clothing_item_source
        BEFORE INSERT OR UPDATE ON public.clothing_item
        FOR EACH ROW EXECUTE FUNCTION public.guard_clothing_item_source()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER trg_clothing_item_source ON public.clothing_item")
    op.execute("DROP TRIGGER trg_draft_garment_review ON public.draft_garment")
    op.execute("DROP FUNCTION public.guard_clothing_item_source()")
    op.execute("DROP FUNCTION public.guard_draft_garment_review()")
    op.drop_table("clothing_item")
    op.drop_table("draft_garment")
    op.drop_table("processing_job")
    op.drop_table("upload_photo")
