import uuid
from datetime import UTC, date, datetime
from typing import Annotated, Any, Literal

from pydantic import (
    BeforeValidator,
    EmailStr,
    FiniteFloat,
    StringConstraints,
    computed_field,
)
from pydantic_core import PydanticCustomError
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKeyConstraint,
    Index,
    Integer,
    PrimaryKeyConstraint,
    Text,
    UniqueConstraint,
    Uuid,
    false,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlmodel import Field, SQLModel

from app.core.media_links import signed_url


def get_datetime_utc() -> datetime:
    return datetime.now(UTC)


# Which clothes the user wears. None until an older user chooses in Settings.
Wears = Literal["womens", "mens", "both"]


# Shared properties
class UserBase(SQLModel):
    email: EmailStr = Field(unique=True, index=True, max_length=255)
    is_active: bool = True
    is_superuser: bool = False
    full_name: str | None = Field(default=None, max_length=255)
    wears: Wears | None = Field(default=None, sa_type=Text)


# Properties to receive via API on creation
class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=128)


class UserRegister(SQLModel):
    email: EmailStr = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=255)
    wears: Wears | None = None


def reject_null(value: Any) -> Any:
    if value is None:
        raise PydanticCustomError("none_not_allowed", "This field may not be null")
    return value


# Defaults allow omission; validation rejects explicit null for required DB fields.
class UserUpdate(SQLModel):
    email: Annotated[EmailStr | None, BeforeValidator(reject_null)] = Field(
        default=None, max_length=255
    )
    is_active: Annotated[bool | None, BeforeValidator(reject_null)] = None
    is_superuser: Annotated[bool | None, BeforeValidator(reject_null)] = None
    full_name: str | None = Field(default=None, max_length=255)
    password: Annotated[str | None, BeforeValidator(reject_null)] = Field(
        default=None, min_length=8, max_length=128
    )


class UserUpdateMe(SQLModel):
    full_name: str | None = Field(default=None, max_length=255)
    email: Annotated[EmailStr | None, BeforeValidator(reject_null)] = Field(
        default=None, max_length=255
    )
    wears: Annotated[Wears | None, BeforeValidator(reject_null)] = None


class UpdatePassword(SQLModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


# Database model, database table inferred from class name
class User(UserBase, table=True):
    __table_args__ = (
        CheckConstraint("wears IN ('womens', 'mens', 'both')", name="ck_user_wears"),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    hashed_password: str
    created_at: datetime | None = Field(default_factory=get_datetime_utc)


class UploadPhoto(SQLModel, table=True):
    __tablename__ = "upload_photo"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_upload_photo"),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_upload_photo_owner_id_user",
            ondelete="CASCADE",
        ),
        UniqueConstraint("id", "owner_id", name="uq_upload_photo_id_owner_id"),
        CheckConstraint(
            "original_file_path ~ '[^[:space:]]'",
            name="ck_upload_photo_original_file_path_nonblank",
        ),
        CheckConstraint(
            "original_filename ~ '[^[:space:]]'",
            name="ck_upload_photo_original_filename_nonblank",
        ),
        Index("ix_upload_photo_owner_created_id", "owner_id", "created_at", "id"),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_id: uuid.UUID = Field(nullable=False)
    original_file_path: str = Field(sa_column=Column(Text(), nullable=False))
    original_filename: str = Field(sa_column=Column(Text(), nullable=False))
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )


class ProcessingJob(SQLModel, table=True):
    __tablename__ = "processing_job"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_processing_job"),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_processing_job_owner_id_user",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["upload_id", "owner_id"],
            ["upload_photo.id", "upload_photo.owner_id"],
            name="fk_processing_job_upload_owner_upload_photo",
            ondelete="CASCADE",
        ),
        UniqueConstraint("upload_id", name="uq_processing_job_upload_id"),
        CheckConstraint(
            "status IN ('queued', 'processing', 'ready_for_review', 'failed')",
            name="ck_processing_job_status",
        ),
        CheckConstraint(
            "attempts BETWEEN 0 AND 3", name="ck_processing_job_attempts_range"
        ),
        # Three total executions: queued jobs must have another attempt available.
        CheckConstraint(
            "(status = 'queued' AND attempts < 3) OR "
            "(status <> 'queued' AND attempts >= 1)",
            name="ck_processing_job_attempts_status",
        ),
        CheckConstraint(
            "(status = 'queued' AND started_at IS NULL AND finished_at IS NULL) OR "
            "(status = 'processing' AND started_at IS NOT NULL AND finished_at IS NULL) OR "
            "(status IN ('ready_for_review', 'failed') "
            "AND started_at IS NOT NULL AND finished_at IS NOT NULL)",
            name="ck_processing_job_timestamps_status",
        ),
        CheckConstraint(
            "finished_at >= started_at", name="ck_processing_job_timestamp_order"
        ),
        Index("ix_processing_job_owner_status", "owner_id", "status"),
        Index(
            "ix_processing_job_queued_id",
            "id",
            postgresql_where=text("status = 'queued'"),
        ),
        Index(
            "ix_processing_job_processing_started_id",
            "started_at",
            "id",
            postgresql_where=text("status = 'processing'"),
        ),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_id: uuid.UUID = Field(nullable=False)
    upload_id: uuid.UUID = Field(nullable=False)
    status: str = Field(
        default="queued",
        sa_column=Column(Text(), nullable=False, server_default="queued"),
    )
    step: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    attempts: int = Field(
        default=0, sa_column=Column(Integer(), nullable=False, server_default="0")
    )
    error: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    started_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    finished_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class DraftGarment(SQLModel, table=True):
    __tablename__ = "draft_garment"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_draft_garment"),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_draft_garment_owner_id_user",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["upload_id", "owner_id"],
            ["upload_photo.id", "upload_photo.owner_id"],
            name="fk_draft_garment_upload_owner_upload_photo",
            ondelete="CASCADE",
        ),
        UniqueConstraint("id", "owner_id", name="uq_draft_garment_id_owner_id"),
        CheckConstraint(
            "review_state IN ('pending', 'approved', 'rejected')",
            name="ck_draft_garment_review_state",
        ),
        CheckConstraint(
            "jsonb_typeof(predicted) = 'object'",
            name="ck_draft_garment_predicted_object",
        ),
        CheckConstraint(
            "jsonb_typeof(edited_values) = 'object'",
            name="ck_draft_garment_edited_values_object",
        ),
        CheckConstraint(
            "model_version ~ '[^[:space:]]'",
            name="ck_draft_garment_model_version_nonblank",
        ),
        CheckConstraint(
            "cutout_path IS NULL OR cutout_path ~ '[^[:space:]]'",
            name="ck_draft_garment_cutout_path_nonblank",
        ),
        CheckConstraint("image_number >= 0", name="ck_draft_garment_image_number"),
        Index("ix_draft_garment_upload_owner", "upload_id", "owner_id"),
        Index(
            "ix_draft_garment_owner_review_created_id",
            "owner_id",
            "review_state",
            "created_at",
            "id",
        ),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    upload_id: uuid.UUID = Field(nullable=False)
    owner_id: uuid.UUID = Field(nullable=False)
    predicted: dict[str, Any] = Field(
        sa_column=Column(JSONB(none_as_null=True), nullable=False)
    )
    model_version: str = Field(sa_column=Column(Text(), nullable=False))
    edited_values: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(
            JSONB(none_as_null=True), nullable=False, server_default=text("'{}'::jsonb")
        ),
    )
    # The image the user sees, and the one an approved item gets.
    cutout_path: str | None = Field(
        default=None, sa_column=Column(Text(), nullable=True)
    )
    # Every image made for this garment, oldest first. Empty for older drafts.
    image_paths: list[str] = Field(
        default_factory=list,
        sa_column=Column(
            ARRAY(Text()), nullable=False, server_default=text("'{}'::text[]")
        ),
    )
    # Which of them cutout_path is, from 0. It stays when the cleanup forgets the files.
    image_number: int = Field(
        default=0, sa_column=Column(Integer(), nullable=False, server_default="0")
    )
    # What the images are made from: the garment as cut from the photo, its place there
    # (left, top, right, bottom), and its type when other clothes mostly cover it.
    garment_path: str | None = Field(
        default=None, sa_column=Column(Text(), nullable=True)
    )
    garment_box: list[int] | None = Field(
        default=None, sa_column=Column(ARRAY(Integer()), nullable=True)
    )
    garment_type: str | None = Field(
        default=None, sa_column=Column(Text(), nullable=True)
    )
    review_state: str = Field(
        default="pending",
        sa_column=Column(Text(), nullable=False, server_default="pending"),
    )
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )


class PipelineStep(SQLModel, table=True):
    """What one step of the pipeline did with a photo, for the admin panel: a model
    call, or work by our own code. Every attempt keeps its own steps."""

    __tablename__ = "pipeline_step"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_pipeline_step"),
        ForeignKeyConstraint(
            ["upload_id"],
            ["upload_photo.id"],
            name="fk_pipeline_step_upload_id_upload_photo",
            ondelete="CASCADE",
        ),
        CheckConstraint("seconds >= 0", name="ck_pipeline_step_seconds_nonnegative"),
        Index("ix_pipeline_step_upload_started", "upload_id", "started_at"),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    upload_id: uuid.UUID = Field(nullable=False)
    attempt: int = Field(sa_column=Column(Integer(), nullable=False))
    # Which garment of the photo, from 0. Null for steps on the whole photo.
    garment: int | None = Field(
        default=None, sa_column=Column(Integer(), nullable=True)
    )
    name: str = Field(sa_column=Column(Text(), nullable=False))
    # Null when our own code did the work.
    model: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    prompt: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    answer: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    # Paths under MEDIA_ROOT. A picture that one step made and another used has the
    # same path in both.
    input_images: list[str] = Field(
        default_factory=list,
        sa_column=Column(
            ARRAY(Text()), nullable=False, server_default=text("'{}'::text[]")
        ),
    )
    output_images: list[str] = Field(
        default_factory=list,
        sa_column=Column(
            ARRAY(Text()), nullable=False, server_default=text("'{}'::text[]")
        ),
    )
    error: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    started_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    seconds: float = Field(sa_column=Column(Float(), nullable=False))
    # Null when the provider did not say, and for free models.
    cost_usd: float | None = Field(
        default=None, sa_column=Column(Float(), nullable=True)
    )


class ClothingItem(SQLModel, table=True):
    __tablename__ = "clothing_item"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_clothing_item"),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_clothing_item_owner_id_user",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["source_draft_id", "owner_id"],
            ["draft_garment.id", "draft_garment.owner_id"],
            name="fk_clothing_item_source_draft_owner_draft_garment",
            # Preserve ownership and the saved item when its source is deleted.
            ondelete="SET NULL (source_draft_id)",
        ),
        UniqueConstraint("source_draft_id", name="uq_clothing_item_source_draft_id"),
        CheckConstraint("name ~ '[^[:space:]]'", name="ck_clothing_item_name_nonblank"),
        CheckConstraint(
            "category ~ '[^[:space:]]'", name="ck_clothing_item_category_nonblank"
        ),
        CheckConstraint(
            "type IS NULL OR type ~ '[^[:space:]]'",
            name="ck_clothing_item_type_nonblank",
        ),
        CheckConstraint(
            "jsonb_typeof(details) = 'object'", name="ck_clothing_item_details_object"
        ),
        CheckConstraint(
            "jsonb_typeof(image_paths) = 'object'",
            name="ck_clothing_item_image_paths_object",
        ),
        # CASE avoids calling array_position on unsupported multidimensional arrays.
        *(
            CheckConstraint(
                f"CASE WHEN cardinality({column}) = 0 THEN true "
                f"WHEN array_ndims({column}) = 1 "
                f"THEN array_position({column}, NULL) IS NULL ELSE false END",
                name=f"ck_clothing_item_{column}_array",
            )
            for column in ("colors", "styles", "seasons")
        ),
        CheckConstraint(
            "updated_at >= created_at", name="ck_clothing_item_timestamp_order"
        ),
        Index("ix_clothing_item_owner_created_id", "owner_id", "created_at", "id"),
        Index("ix_clothing_item_owner_category_type", "owner_id", "category", "type"),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_id: uuid.UUID = Field(nullable=False)
    name: str = Field(sa_column=Column(Text(), nullable=False))
    category: str = Field(sa_column=Column(Text(), nullable=False))
    type: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    colors: list[str] = Field(
        default_factory=list,
        sa_column=Column(
            ARRAY(Text()), nullable=False, server_default=text("'{}'::text[]")
        ),
    )
    styles: list[str] = Field(
        default_factory=list,
        sa_column=Column(
            ARRAY(Text()), nullable=False, server_default=text("'{}'::text[]")
        ),
    )
    seasons: list[str] = Field(
        default_factory=list,
        sa_column=Column(
            ARRAY(Text()), nullable=False, server_default=text("'{}'::text[]")
        ),
    )
    details: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(
            JSONB(none_as_null=True), nullable=False, server_default=text("'{}'::jsonb")
        ),
    )
    favorite: bool = Field(
        default=False,
        sa_column=Column(Boolean(), nullable=False, server_default=false()),
    )
    # Archived items leave the closet but stay in saved looks and the calendar.
    archived: bool = Field(
        default=False,
        sa_column=Column(Boolean(), nullable=False, server_default=false()),
    )
    brand: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    notes: str | None = Field(default=None, sa_column=Column(Text(), nullable=True))
    image_paths: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(
            JSONB(none_as_null=True), nullable=False, server_default=text("'{}'::jsonb")
        ),
    )
    source_draft_id: uuid.UUID | None = Field(default=None, nullable=True)
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )
    updated_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            onupdate=get_datetime_utc,
        ),
    )


# Closet API schemas. Category, type, colors, styles, seasons and details are
# also checked against taxonomy/clothing.json in the items routes.
ItemName = Annotated[str, StringConstraints(max_length=255, pattern=r"\S")]
ItemText = Annotated[str, StringConstraints(max_length=1000)]
TaxonomyValue = Annotated[str, StringConstraints(max_length=100)]


class ClothingItemCreate(SQLModel):
    name: ItemName
    category: TaxonomyValue
    type: TaxonomyValue | None = None
    colors: list[TaxonomyValue] = Field(default_factory=list, max_length=20)
    styles: list[TaxonomyValue] = Field(default_factory=list, max_length=20)
    seasons: list[TaxonomyValue] = Field(default_factory=list, max_length=20)
    details: dict[str, TaxonomyValue] = Field(default_factory=dict, max_length=20)
    favorite: bool = False
    archived: bool = False
    brand: ItemText | None = None
    notes: ItemText | None = None


# Omitted fields stay unchanged; null clears only type, brand and notes.
class ClothingItemUpdate(SQLModel):
    name: Annotated[ItemName | None, BeforeValidator(reject_null)] = None
    category: Annotated[TaxonomyValue | None, BeforeValidator(reject_null)] = None
    type: TaxonomyValue | None = None
    colors: Annotated[list[TaxonomyValue] | None, BeforeValidator(reject_null)] = Field(
        default=None, max_length=20
    )
    styles: Annotated[list[TaxonomyValue] | None, BeforeValidator(reject_null)] = Field(
        default=None, max_length=20
    )
    seasons: Annotated[list[TaxonomyValue] | None, BeforeValidator(reject_null)] = (
        Field(default=None, max_length=20)
    )
    details: Annotated[
        dict[str, TaxonomyValue] | None, BeforeValidator(reject_null)
    ] = Field(default=None, max_length=20)
    favorite: Annotated[bool | None, BeforeValidator(reject_null)] = None
    archived: Annotated[bool | None, BeforeValidator(reject_null)] = None
    brand: ItemText | None = None
    notes: ItemText | None = None


class ClothingItemPublic(SQLModel):
    id: uuid.UUID
    name: str
    category: str
    type: str | None
    colors: list[str]
    styles: list[str]
    seasons: list[str]
    details: dict[str, Any]
    favorite: bool
    archived: bool
    brand: str | None
    notes: str | None
    created_at: datetime
    updated_at: datetime
    image_paths: dict[str, Any] = Field(default_factory=dict, exclude=True)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def image_urls(self) -> dict[str, str]:
        """Signed links by kind, such as "photo" or "cutout"."""
        return {
            kind: signed_url(path)
            for kind, path in self.image_paths.items()
            if isinstance(path, str)
        }


class ClothingItemsPublic(SQLModel):
    data: list[ClothingItemPublic]
    count: int


class Outfit(SQLModel, table=True):
    """A saved look. Its pieces are OutfitItem rows; deleting a garment removes
    it from the look but keeps the look."""

    __tablename__ = "outfit"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_outfit"),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_outfit_owner_id_user",
            ondelete="CASCADE",
        ),
        CheckConstraint("name ~ '[^[:space:]]'", name="ck_outfit_name_nonblank"),
        CheckConstraint(
            "occasion IN ('casual', 'work', 'party', 'date', 'travel')",
            name="ck_outfit_occasion",
        ),
        CheckConstraint("updated_at >= created_at", name="ck_outfit_timestamp_order"),
        Index("ix_outfit_owner_created_id", "owner_id", "created_at", "id"),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_id: uuid.UUID = Field(nullable=False)
    name: str = Field(sa_column=Column(Text(), nullable=False))
    occasion: str = Field(sa_column=Column(Text(), nullable=False))
    season: str = Field(sa_column=Column(Text(), nullable=False))
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )
    updated_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            onupdate=get_datetime_utc,
        ),
    )


class OutfitItem(SQLModel, table=True):
    """One piece of a look and where it sits on the look's canvas."""

    __tablename__ = "outfit_item"
    __table_args__ = (
        PrimaryKeyConstraint("outfit_id", "clothing_item_id", name="pk_outfit_item"),
        ForeignKeyConstraint(
            ["outfit_id"],
            ["outfit.id"],
            name="fk_outfit_item_outfit_id_outfit",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["clothing_item_id"],
            ["clothing_item.id"],
            name="fk_outfit_item_clothing_item_id_clothing_item",
            ondelete="CASCADE",
        ),
        CheckConstraint("position >= 0", name="ck_outfit_item_position_nonnegative"),
        CheckConstraint("scale > 0", name="ck_outfit_item_scale_positive"),
        Index("ix_outfit_item_clothing_item_id", "clothing_item_id"),
    )

    outfit_id: uuid.UUID = Field(primary_key=True)
    clothing_item_id: uuid.UUID = Field(primary_key=True)
    position: int = Field(sa_column=Column(Integer(), nullable=False))
    x: float = Field(sa_column=Column(Float(), nullable=False))
    y: float = Field(sa_column=Column(Float(), nullable=False))
    scale: float = Field(sa_column=Column(Float(), nullable=False))
    rotation: float = Field(sa_column=Column(Float(), nullable=False))
    z_index: int = Field(sa_column=Column(Integer(), nullable=False))


class CalendarEntry(SQLModel, table=True):
    """A look planned for a day. A day can hold several looks, each only once."""

    __tablename__ = "calendar_entry"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_calendar_entry"),
        ForeignKeyConstraint(
            ["outfit_id"],
            ["outfit.id"],
            name="fk_calendar_entry_outfit_id_outfit",
            ondelete="CASCADE",
        ),
        UniqueConstraint("outfit_id", "day", name="uq_calendar_entry_outfit_id_day"),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    outfit_id: uuid.UUID = Field(nullable=False)
    day: date = Field(sa_column=Column(Date(), nullable=False))
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )


# From "All color" to "Only neutral" on the taste quiz's line; "both" is its middle.
ColorPreference = Literal[
    "all_color", "mostly_color", "both", "mostly_neutral", "all_neutral"
]

# A picture in the taste quiz, named for what it shows: whose clothes, style, season.
# For example "womens-old-money-winter". The pictures are in the frontend.
QuizLook = Annotated[
    str,
    StringConstraints(
        pattern=r"^(womens|mens)-[a-z0-9]+(-[a-z0-9]+)*-(summer|midseason|winter)$",
        max_length=60,
    ),
]


class TasteQuiz(SQLModel, table=True):
    """A user's answers to the taste quiz, for the recommendation system."""

    __tablename__ = "taste_quiz"
    __table_args__ = (
        PrimaryKeyConstraint("owner_id", name="pk_taste_quiz"),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_taste_quiz_owner_id_user",
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "color_preference IN ('all_color', 'mostly_color', 'both', "
            "'mostly_neutral', 'all_neutral')",
            name="ck_taste_quiz_color_preference",
        ),
    )

    owner_id: uuid.UUID = Field(nullable=False)
    color_preference: str = Field(sa_column=Column(Text(), nullable=False))
    liked_looks: list[str] = Field(sa_column=Column(ARRAY(Text()), nullable=False))
    answered_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )


class TasteQuizAnswers(SQLModel):
    color_preference: ColorPreference
    liked_looks: list[QuizLook] = Field(min_length=1, max_length=200)


class TasteQuizPublic(SQLModel):
    # Empty until the user answers.
    color_preference: ColorPreference | None = None
    liked_looks: list[str] = []
    answered_at: datetime | None = None


# "worn" is the outfit of one day; "loved" is a look the user likes, from anywhere.
StylePhotoKind = Literal["worn", "loved"]


class StylePhoto(SQLModel, table=True):
    """A photo in the My Style tab, for the recommendation system."""

    __tablename__ = "style_photo"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_style_photo"),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_style_photo_owner_id_user",
            ondelete="CASCADE",
        ),
        # One outfit a day; loved looks have no day, so they are not limited.
        UniqueConstraint("owner_id", "day", name="uq_style_photo_owner_id_day"),
        CheckConstraint(
            "(kind = 'worn' AND day IS NOT NULL) OR (kind = 'loved' AND day IS NULL)",
            name="ck_style_photo_kind_day",
        ),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_id: uuid.UUID = Field(nullable=False)
    kind: str = Field(sa_column=Column(Text(), nullable=False))
    day: date | None = Field(default=None, sa_column=Column(Date()))
    note: str | None = Field(default=None, sa_column=Column(Text()))
    # The user asked the photo pipeline to add this outfit's pieces to the closet.
    sent_to_closet: bool = Field(
        default=False,
        sa_column=Column(Boolean(), nullable=False, server_default=false()),
    )
    image_path: str = Field(sa_column=Column(Text(), nullable=False))
    preview_path: str | None = Field(default=None, sa_column=Column(Text()))
    created_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )


class StylePhotoUpdate(SQLModel):
    note: str | None = Field(default=None, max_length=500)
    sent_to_closet: Annotated[bool | None, BeforeValidator(reject_null)] = None


class StylePhotoPublic(SQLModel):
    id: uuid.UUID
    kind: StylePhotoKind
    day: date | None
    note: str | None
    sent_to_closet: bool
    created_at: datetime
    image_path: str = Field(exclude=True)
    preview_path: str | None = Field(exclude=True)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def image_url(self) -> str:
        return signed_url(self.image_path)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def preview_url(self) -> str:
        return signed_url(self.preview_path or self.image_path)


class StylePhotosPublic(SQLModel):
    data: list[StylePhotoPublic]
    count: int


# Saved looks API schemas. The season must come from taxonomy/clothing.json.
Occasion = Literal["casual", "work", "party", "date", "travel"]


RejectionReason = Literal["colors", "combination", "piece", "style"]


class RejectedLook(SQLModel, table=True):
    """A suggested look the user said no to, for the recommendation system."""

    __tablename__ = "rejected_look"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_rejected_look"),
        UniqueConstraint(
            "owner_id", "item_ids", name="uq_rejected_look_owner_id_item_ids"
        ),
        ForeignKeyConstraint(
            ["owner_id"],
            ["user.id"],
            name="fk_rejected_look_owner_id_user",
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "reason IN ('colors', 'combination', 'piece', 'style')",
            name="ck_rejected_look_reason",
        ),
    )

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_id: uuid.UUID = Field(nullable=False)
    # The look's pieces, sorted. A piece deleted later stays listed here.
    item_ids: list[uuid.UUID] = Field(sa_column=Column(ARRAY(Uuid()), nullable=False))
    # None when the user skipped the question.
    reason: str | None = Field(default=None, sa_column=Column(Text()))
    # What the user asked for; None for the ideas shown without a request.
    request: str | None = Field(default=None, sa_column=Column(Text()))
    rejected_at: datetime = Field(
        default_factory=get_datetime_utc,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=func.now()
        ),
    )


class RejectedLookIn(SQLModel):
    item_ids: list[uuid.UUID] = Field(min_length=1, max_length=30)
    reason: RejectionReason | None = None
    request: ItemText | None = None


class RejectedLookPublic(SQLModel):
    item_ids: list[uuid.UUID]
    reason: RejectionReason | None
    request: str | None
    rejected_at: datetime


class RejectedLooksPublic(SQLModel):
    data: list[RejectedLookPublic]
    count: int


class OutfitItemIn(SQLModel):
    clothing_item_id: uuid.UUID
    x: FiniteFloat
    y: FiniteFloat
    scale: float = Field(gt=0, le=10)
    rotation: FiniteFloat
    z_index: int = Field(ge=-10_000, le=10_000)


class OutfitItemPublic(OutfitItemIn):
    position: int


class OutfitIn(SQLModel):
    """A whole look; saving it replaces the name, details and every piece."""

    name: ItemName
    occasion: Occasion
    season: TaxonomyValue
    items: list[OutfitItemIn] = Field(min_length=1, max_length=30)


class OutfitPublic(SQLModel):
    id: uuid.UUID
    name: str
    occasion: str
    season: str
    created_at: datetime
    updated_at: datetime
    items: list[OutfitItemPublic]


class OutfitsPublic(SQLModel):
    data: list[OutfitPublic]
    count: int


class CalendarEntryCreate(SQLModel):
    outfit_id: uuid.UUID
    day: date


class CalendarEntryPublic(SQLModel):
    id: uuid.UUID
    outfit_id: uuid.UUID
    day: date


class CalendarEntriesPublic(SQLModel):
    data: list[CalendarEntryPublic]
    count: int


class DraftPublic(SQLModel):
    id: uuid.UUID
    upload_id: uuid.UUID
    review_state: str
    # The AI's guess with the user's edits on top; approving saves these values.
    values: dict[str, Any]
    predicted: dict[str, Any]
    edited_values: dict[str, Any]
    warnings: list[str]
    model_version: str
    item_id: uuid.UUID | None
    # The draft's cutout, or the uploaded photo while there is none.
    image_url: str | None
    # Every image made for the garment, oldest first, and which one is chosen.
    image_urls: list[str]
    image_number: int
    can_make_image: bool
    created_at: datetime


class DraftImageChoice(SQLModel):
    number: int = Field(ge=0)


class DraftsPublic(SQLModel):
    data: list[DraftPublic]
    count: int


class UploadAccepted(SQLModel):
    upload_id: uuid.UUID
    job_id: uuid.UUID


class UploadPhotoPublic(SQLModel):
    id: uuid.UUID
    original_filename: str
    created_at: datetime
    job_id: uuid.UUID | None


class ProcessingJobPublic(SQLModel):
    id: uuid.UUID
    upload_id: uuid.UUID
    status: str
    step: str | None
    error: str | None
    draft_ids: list[uuid.UUID]


class ItemSuggestions(SQLModel):
    name: str
    category: str
    type: str | None
    colors: list[str]
    styles: list[str]
    seasons: list[str]
    details: dict[str, str]
    # The model that answered, such as "muse-glimmer-1.5:latest".
    source: str


# Properties to return via API, id is always required
class UserPublic(UserBase):
    id: uuid.UUID
    created_at: datetime | None = None


class UsersPublic(SQLModel):
    data: list[UserPublic]
    count: int


# Generic message
class Message(SQLModel):
    message: str


# JSON payload containing access token
class Token(SQLModel):
    access_token: str
    token_type: str = "bearer"


# Contents of JWT token
class TokenPayload(SQLModel):
    sub: uuid.UUID


class AdminGarment(SQLModel):
    """What the user got for one garment, before their own edits."""

    name: str
    category: str | None
    type: str | None
    colors: list[str]
    warnings: list[str]
    image_url: str | None
    # The user's decision: pending, approved or rejected.
    review_state: str


class AdminPhoto(SQLModel):
    """One uploaded photo in the admin panel, of any user."""

    id: uuid.UUID
    owner: str
    created_at: datetime
    status: str
    attempts: int
    error: str | None
    photo_url: str
    garments: list[AdminGarment]
    # The steps that failed in the last attempt.
    failed_steps: list[str]
    # The tries that ended without a failed step: the worker stopped in the middle.
    interrupted: list[int]
    # Null when no step was recorded, such as for photos older than the recording.
    ai_calls: int | None
    seconds: float | None
    cost_usd: float | None


class AdminPhotos(SQLModel):
    data: list[AdminPhoto]
    count: int


class AdminUser(SQLModel):
    """A user in the admin panel's user filter."""

    id: uuid.UUID
    name: str
    email: str


class AdminStep(SQLModel):
    # The user asked for another image, after the photo was done.
    another_image: bool
    attempt: int
    garment: int | None
    name: str
    model: str | None
    prompt: str | None
    answer: str | None
    input_urls: list[str]
    output_urls: list[str]
    error: str | None
    started_at: datetime
    seconds: float
    cost_usd: float | None


class AdminPhotoDetail(AdminPhoto):
    steps: list[AdminStep]


class AdminStepTotals(SQLModel):
    name: str
    model: str | None
    runs: int
    failed: int
    seconds: float
    slowest: float
    cost_usd: float


class AdminDay(SQLModel):
    day: date
    cost_usd: float


class AdminTotals(SQLModel):
    photos: int
    average_seconds: float
    steps: list[AdminStepTotals]
    days: list[AdminDay]
