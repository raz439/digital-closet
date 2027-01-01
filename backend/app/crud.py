import uuid
from collections.abc import Sequence
from typing import Any

from sqlmodel import Session, col, select

from app.core.security import get_password_hash, verify_password
from app.models import (
    ClothingItem,
    DraftGarment,
    Outfit,
    OutfitItem,
    OutfitItemPublic,
    OutfitPublic,
    PipelineStep,
    StylePhoto,
    UploadPhoto,
    User,
    UserCreate,
    UserUpdate,
)
from app.storage import delete_file


def create_user(*, session: Session, user_create: UserCreate) -> User:
    db_obj = User.model_validate(
        user_create, update={"hashed_password": get_password_hash(user_create.password)}
    )
    session.add(db_obj)
    session.commit()
    session.refresh(db_obj)
    return db_obj


def update_user(*, session: Session, db_user: User, user_in: UserUpdate) -> Any:
    user_data = user_in.model_dump(exclude_unset=True)
    extra_data = {}
    if "password" in user_data:
        password = user_data["password"]
        hashed_password = get_password_hash(password)
        extra_data["hashed_password"] = hashed_password
    db_user.sqlmodel_update(user_data, update=extra_data)
    session.add(db_user)
    session.commit()
    session.refresh(db_user)
    return db_user


def get_user_by_email(*, session: Session, email: str) -> User | None:
    statement = select(User).where(User.email == email)
    session_user = session.exec(statement).first()
    return session_user


# Dummy hash to use for timing attack prevention when user is not found
# This is an Argon2 hash of a random password, used to ensure constant-time comparison
DUMMY_HASH = "$argon2id$v=19$m=65536,t=3,p=4$MjQyZWE1MzBjYjJlZTI0Yw$YTU4NGM5ZTZmYjE2NzZlZjY0ZWY3ZGRkY2U2OWFjNjk"


def authenticate(*, session: Session, email: str, password: str) -> User | None:
    db_user = get_user_by_email(session=session, email=email)
    if not db_user:
        # Prevent timing attacks by running password verification even when user doesn't exist
        # This ensures the response time is similar whether or not the email exists
        verify_password(password, DUMMY_HASH)
        return None
    verified, updated_password_hash = verify_password(password, db_user.hashed_password)
    if not verified:
        return None
    if updated_password_hash:
        db_user.hashed_password = updated_password_hash
        session.add(db_user)
        session.commit()
        session.refresh(db_user)
    return db_user


def get_owned_clothing_item(
    *, session: Session, owner_id: uuid.UUID, item_id: uuid.UUID
) -> ClothingItem | None:
    """Return the item only if it belongs to owner_id."""
    statement = select(ClothingItem).where(
        ClothingItem.id == item_id, ClothingItem.owner_id == owner_id
    )
    return session.exec(statement).first()


def get_owned_outfit(
    *,
    session: Session,
    owner_id: uuid.UUID,
    outfit_id: uuid.UUID,
    for_update: bool = False,
) -> Outfit | None:
    """Return the look only if it belongs to owner_id, locked when for_update."""
    statement = select(Outfit).where(
        Outfit.id == outfit_id, Outfit.owner_id == owner_id
    )
    if for_update:
        statement = statement.with_for_update()
    return session.exec(statement).first()


def outfits_public(
    *, session: Session, outfits: Sequence[Outfit]
) -> list[OutfitPublic]:
    """The looks with their pieces, in position order."""
    pieces = session.exec(
        select(OutfitItem)
        .where(col(OutfitItem.outfit_id).in_([outfit.id for outfit in outfits]))
        .order_by(col(OutfitItem.position))
    ).all()
    by_outfit: dict[uuid.UUID, list[OutfitItemPublic]] = {}
    for piece in pieces:
        by_outfit.setdefault(piece.outfit_id, []).append(
            OutfitItemPublic.model_validate(piece)
        )
    return [
        OutfitPublic.model_validate(
            outfit, update={"items": by_outfit.get(outfit.id, [])}
        )
        for outfit in outfits
    ]


def draft_files(draft: DraftGarment) -> set[str]:
    """Paths of every image file the draft uses."""
    paths = {draft.cutout_path, draft.garment_path, *draft.image_paths}
    return {path for path in paths if path is not None}


def owned_file_paths(*, session: Session, owner_id: uuid.UUID) -> list[str]:
    """Paths under MEDIA_ROOT of every image file the user owns."""
    originals = session.exec(
        select(UploadPhoto.original_file_path).where(UploadPhoto.owner_id == owner_id)
    ).all()
    drafts = session.exec(
        select(DraftGarment).where(DraftGarment.owner_id == owner_id)
    ).all()
    steps = session.exec(
        select(PipelineStep)
        .join(UploadPhoto, col(UploadPhoto.id) == col(PipelineStep.upload_id))
        .where(UploadPhoto.owner_id == owner_id)
    ).all()
    item_images = session.exec(
        select(ClothingItem.image_paths).where(ClothingItem.owner_id == owner_id)
    ).all()
    style_photos = session.exec(
        select(StylePhoto).where(StylePhoto.owner_id == owner_id)
    ).all()
    return [
        *originals,
        *(photo.image_path for photo in style_photos),
        *(photo.preview_path for photo in style_photos if photo.preview_path),
        *(path for draft in drafts for path in draft_files(draft)),
        *{p for step in steps for p in step.input_images + step.output_images},
        *(p for paths in item_images for p in paths.values() if isinstance(p, str)),
    ]


def delete_user(*, session: Session, user: User) -> None:
    """Delete the user and their rows (the database cascades), then their files."""
    paths = owned_file_paths(session=session, owner_id=user.id)
    session.delete(user)
    session.commit()
    for path in paths:
        delete_file(path)
