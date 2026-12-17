import uuid
from typing import Any

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.config import settings
from app.models import DraftGarment, UploadPhoto, User
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

DRAFTS = f"{settings.API_V1_STR}/drafts/"
PREDICTED = {
    "name": "T-shirt",
    "category": "tops",
    "type": "T-Shirt",
    "colors": ["white"],
    "styles": ["casual"],
    "seasons": ["summer"],
    "details": {"pattern": "solid"},
    "warnings": ["Made-up draft"],
}


def new_user(client: TestClient, db: Session) -> tuple[dict[str, str], uuid.UUID]:
    email = random_email()
    headers = authentication_token_from_email(client=client, email=email, db=db)
    user = db.exec(select(User).where(User.email == email)).one()
    return headers, user.id


def add_draft(db: Session, owner_id: uuid.UUID, predicted: dict[str, Any]) -> str:
    upload = UploadPhoto(
        owner_id=owner_id, original_file_path="originals/x.jpg", original_filename="x"
    )
    db.add(upload)
    db.flush()
    draft = DraftGarment(
        upload_id=upload.id, owner_id=owner_id, predicted=predicted, model_version="t1"
    )
    db.add(draft)
    db.commit()
    return str(draft.id)


def test_edit_then_approve_adds_one_item_to_the_closet(
    client: TestClient, db: Session
) -> None:
    headers, owner_id = new_user(client, db)
    draft_id = add_draft(db, owner_id, PREDICTED)

    listed = client.get(DRAFTS, headers=headers, params={"review_state": "pending"})
    assert [d["id"] for d in listed.json()["data"]] == [draft_id]
    draft = listed.json()["data"][0]
    assert draft["values"]["name"] == "T-shirt"
    assert "warnings" not in draft["values"]
    assert draft["warnings"] == ["Made-up draft"]

    r = client.patch(
        f"{DRAFTS}{draft_id}",
        headers=headers,
        json={"name": "My white tee", "colors": ["white", "black"], "favorite": True},
    )
    assert r.status_code == 200
    assert r.json()["values"]["name"] == "My white tee"
    assert r.json()["predicted"]["name"] == "T-shirt"

    approved = client.post(f"{DRAFTS}{draft_id}/approve", headers=headers)
    assert approved.status_code == 200
    item = approved.json()
    assert (item["name"], item["colors"], item["favorite"]) == (
        "My white tee",
        ["white", "black"],
        True,
    )
    again = client.post(f"{DRAFTS}{draft_id}/approve", headers=headers)
    assert again.json()["id"] == item["id"]
    closet = client.get(f"{settings.API_V1_STR}/items/", headers=headers).json()
    assert [i["id"] for i in closet["data"]] == [item["id"]]

    read = client.get(f"{DRAFTS}{draft_id}", headers=headers).json()
    assert (read["review_state"], read["item_id"]) == ("approved", item["id"])
    # The list builds each draft from batched queries; it must match the read.
    [listed_draft] = client.get(DRAFTS, headers=headers).json()["data"]
    assert listed_draft["image_url"].split("?")[0] == read["image_url"].split("?")[0]
    assert {**listed_draft, "image_url": None} == {**read, "image_url": None}
    assert (
        client.patch(
            f"{DRAFTS}{draft_id}", headers=headers, json={"name": "x"}
        ).status_code
        == 409
    )
    reject = client.post(f"{DRAFTS}{draft_id}/reject", headers=headers)
    assert reject.status_code == 409
    assert reject.json()["error"]["code"] == "conflict"


def test_invalid_values_block_approval_and_rejected_drafts_stay_out(
    client: TestClient, db: Session
) -> None:
    headers, owner_id = new_user(client, db)
    bad = add_draft(db, owner_id, PREDICTED | {"type": "Hoodie"})
    nameless = add_draft(db, owner_id, {"category": "tops"})

    r = client.post(f"{DRAFTS}{bad}/approve", headers=headers)
    assert r.status_code == 422
    assert set(r.json()["error"]["fields"]) == {"type"}
    r = client.post(f"{DRAFTS}{nameless}/approve", headers=headers)
    assert r.status_code == 422
    assert set(r.json()["error"]["fields"]) == {"name"}

    client.patch(f"{DRAFTS}{bad}", headers=headers, json={"type": "Tank Top"})
    assert client.post(f"{DRAFTS}{bad}/approve", headers=headers).status_code == 200

    for _ in range(2):
        r = client.post(f"{DRAFTS}{nameless}/reject", headers=headers)
        assert (r.status_code, r.json()["review_state"]) == (200, "rejected")
    assert (
        client.post(f"{DRAFTS}{nameless}/approve", headers=headers).status_code == 409
    )
    closet = client.get(f"{settings.API_V1_STR}/items/", headers=headers).json()
    assert closet["count"] == 1


def test_users_cannot_see_or_review_each_others_drafts(
    client: TestClient, db: Session
) -> None:
    alice, alice_id = new_user(client, db)
    bob, _ = new_user(client, db)
    draft_id = add_draft(db, alice_id, PREDICTED)

    assert client.get(DRAFTS, headers=bob).json() == {"data": [], "count": 0}
    assert client.get(f"{DRAFTS}{draft_id}", headers=bob).status_code == 404
    assert (
        client.patch(
            f"{DRAFTS}{draft_id}", headers=bob, json={"name": "mine"}
        ).status_code
        == 404
    )
    for action in ("approve", "reject"):
        r = client.post(f"{DRAFTS}{draft_id}/{action}", headers=bob)
        assert r.status_code == 404
    assert client.get(f"{DRAFTS}{draft_id}", headers=alice).json()["review_state"] == (
        "pending"
    )
