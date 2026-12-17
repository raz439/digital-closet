from typing import Any

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

ITEMS = f"{settings.API_V1_STR}/items/"
OUTFITS = f"{settings.API_V1_STR}/outfits/"
CALENDAR = f"{settings.API_V1_STR}/calendar/"

SHIRT = {"name": "Blue tee", "category": "tops"}
LAYOUT = {"x": 0.5, "y": 0.25, "scale": 1.0, "rotation": 0.0, "z_index": 10}


def new_user_headers(client: TestClient, db: Session) -> dict[str, str]:
    return authentication_token_from_email(client=client, email=random_email(), db=db)


def add_item(client: TestClient, headers: dict[str, str]) -> str:
    r = client.post(ITEMS, headers=headers, json=SHIRT)
    assert r.status_code == 201
    return str(r.json()["id"])


def look(*item_ids: str, **values: Any) -> dict[str, Any]:
    return {
        "name": "Office day",
        "occasion": "work",
        "season": "all year",
        "items": [{"clothing_item_id": i, **LAYOUT} for i in item_ids],
    } | values


def error_fields(response: Any) -> set[str]:
    assert response.json()["error"]["code"] == "validation_error"
    return set(response.json()["error"]["fields"])


def test_owner_can_save_read_replace_and_delete_a_look(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)
    shirt, jeans, boots = (add_item(client, headers) for _ in range(3))

    r = client.post(OUTFITS, headers=headers, json=look(shirt, jeans))
    assert r.status_code == 201
    outfit = r.json()
    assert outfit["name"] == "Office day"
    assert outfit["items"] == [
        {"clothing_item_id": shirt, "position": 0, **LAYOUT},
        {"clothing_item_id": jeans, "position": 1, **LAYOUT},
    ]
    assert "owner_id" not in outfit
    url = f"{OUTFITS}{outfit['id']}"

    # Saving again replaces every piece, in the new order.
    moved = LAYOUT | {"x": 0.1, "rotation": 15.5}
    r = client.put(
        url,
        headers=headers,
        json=look(boots, shirt, name="Weekend", occasion="casual")
        | {
            "items": [
                {"clothing_item_id": boots, **moved},
                {"clothing_item_id": shirt, **LAYOUT},
            ]
        },
    )
    assert r.status_code == 200
    assert r.json()["name"] == "Weekend"
    assert r.json()["occasion"] == "casual"
    assert [(p["clothing_item_id"], p["position"]) for p in r.json()["items"]] == [
        (boots, 0),
        (shirt, 1),
    ]
    assert r.json()["items"][0]["rotation"] == 15.5
    assert r.json()["updated_at"] >= outfit["updated_at"]

    assert client.get(url, headers=headers).json() == r.json()
    r = client.get(OUTFITS, headers=headers)
    assert r.json()["count"] == 1
    assert [o["id"] for o in r.json()["data"]] == [outfit["id"]]

    assert client.delete(url, headers=headers).status_code == 200
    r = client.get(url, headers=headers)
    assert r.status_code == 404
    assert r.json()["error"] == {
        "code": "not_found",
        "message": "Look not found",
        "fields": {},
    }


def test_deleting_a_garment_removes_it_but_keeps_the_look(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)
    shirt, jeans = add_item(client, headers), add_item(client, headers)
    outfit = client.post(OUTFITS, headers=headers, json=look(shirt, jeans)).json()

    assert client.delete(f"{ITEMS}{shirt}", headers=headers).status_code == 200
    r = client.get(f"{OUTFITS}{outfit['id']}", headers=headers)
    assert r.status_code == 200
    assert [p["clothing_item_id"] for p in r.json()["items"]] == [jeans]

    # The look stays even when its last piece is deleted.
    assert client.delete(f"{ITEMS}{jeans}", headers=headers).status_code == 200
    r = client.get(f"{OUTFITS}{outfit['id']}", headers=headers)
    assert r.status_code == 200
    assert r.json()["items"] == []


def test_invalid_looks_are_rejected(client: TestClient, db: Session) -> None:
    headers = new_user_headers(client, db)
    shirt = add_item(client, headers)

    r = client.post(OUTFITS, headers=headers, json=look(shirt, season="monsoon"))
    assert r.status_code == 422
    assert error_fields(r) == {"season"}

    r = client.post(OUTFITS, headers=headers, json=look(shirt, shirt))
    assert error_fields(r) == {"items"}

    r = client.post(OUTFITS, headers=headers, json=look(occasion="gala"))
    assert error_fields(r) == {"occasion", "items"}

    r = client.post(OUTFITS, headers=headers, json=look(shirt, name="  "))
    assert error_fields(r) == {"name"}

    bad_layout = look(shirt)
    bad_layout["items"][0] |= {"scale": 0, "z_index": 10**9}
    r = client.post(OUTFITS, headers=headers, json=bad_layout)
    assert error_fields(r) == {"items.0.scale", "items.0.z_index"}

    assert client.get(OUTFITS, headers=headers).json()["count"] == 0


def test_users_cannot_see_change_or_use_each_others_looks(
    client: TestClient, db: Session
) -> None:
    alice = new_user_headers(client, db)
    bob = new_user_headers(client, db)
    alice_shirt = add_item(client, alice)
    bob_shirt = add_item(client, bob)
    alice_look = client.post(OUTFITS, headers=alice, json=look(alice_shirt)).json()
    bob_look = client.post(OUTFITS, headers=bob, json=look(bob_shirt)).json()
    alice_url = f"{OUTFITS}{alice_look['id']}"

    r = client.get(OUTFITS, headers=bob)
    assert [o["id"] for o in r.json()["data"]] == [bob_look["id"]]
    assert r.json()["count"] == 1

    assert client.get(alice_url, headers=bob).status_code == 404
    assert client.put(alice_url, headers=bob, json=look(bob_shirt)).status_code == 404
    assert client.delete(alice_url, headers=bob).status_code == 404

    # Bob cannot put Alice's garment in his own look.
    r = client.post(OUTFITS, headers=bob, json=look(alice_shirt))
    assert error_fields(r) == {"items"}
    r = client.put(
        f"{OUTFITS}{bob_look['id']}", headers=bob, json=look(bob_shirt, alice_shirt)
    )
    assert error_fields(r) == {"items"}

    assert client.get(alice_url, headers=alice).json() == alice_look
    assert client.get(OUTFITS).status_code == 401
