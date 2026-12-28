from typing import Any

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

ITEMS = f"{settings.API_V1_STR}/items/"

SHIRT = {
    "name": "Blue tee",
    "category": "tops",
    "type": "T-Shirt",
    "colors": ["white"],
    "seasons": ["summer"],
    "details": {"fit": "slim"},
}


def new_user_headers(client: TestClient, db: Session) -> dict[str, str]:
    return authentication_token_from_email(client=client, email=random_email(), db=db)


def error_fields(response: Any) -> set[str]:
    assert response.json()["error"]["code"] == "validation_error"
    return set(response.json()["error"]["fields"])


def test_owner_can_add_read_change_and_delete_an_item(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)

    r = client.post(ITEMS, headers=headers, json=SHIRT)
    assert r.status_code == 201
    item = r.json()
    assert item["name"] == "Blue tee"
    assert item["details"] == {"fit": "slim"}
    assert item["favorite"] is False
    assert "owner_id" not in item and "image_paths" not in item

    r = client.patch(
        f"{ITEMS}{item['id']}",
        headers=headers,
        json={"favorite": True, "details": {"fit": "loose", "pattern": "stripes"}},
    )
    assert r.status_code == 200
    assert r.json()["favorite"] is True
    assert r.json()["details"] == {"fit": "loose", "pattern": "stripes"}
    assert r.json()["name"] == "Blue tee"

    r = client.get(ITEMS, headers=headers)
    assert r.json()["count"] == 1
    assert [i["id"] for i in r.json()["data"]] == [item["id"]]

    assert client.delete(f"{ITEMS}{item['id']}", headers=headers).status_code == 200
    r = client.get(f"{ITEMS}{item['id']}", headers=headers)
    assert r.status_code == 404
    assert r.json() == {
        "error": {"code": "not_found", "message": "Item not found", "fields": {}}
    }


def test_values_outside_the_taxonomy_are_rejected(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)

    r = client.post(
        ITEMS,
        headers=headers,
        json=SHIRT | {"type": "Jeans", "colors": ["sky"], "details": {}},
    )
    assert r.status_code == 422
    assert error_fields(r) == {"type", "colors"}

    r = client.post(
        ITEMS, headers=headers, json=SHIRT | {"details": {"heel_height": "high"}}
    )
    assert r.status_code == 422
    assert error_fields(r) == {"details.heel_height"}

    r = client.post(ITEMS, headers=headers, json=SHIRT | {"name": "   "})
    assert r.status_code == 422

    # A change is checked together with the stored values: a shirt type no
    # longer fits once the category becomes shoes.
    item_id = client.post(ITEMS, headers=headers, json=SHIRT).json()["id"]
    r = client.patch(f"{ITEMS}{item_id}", headers=headers, json={"category": "shoes"})
    assert r.status_code == 422
    assert error_fields(r) == {"type"}
    r = client.patch(f"{ITEMS}{item_id}", headers=headers, json={"category": None})
    assert r.status_code == 422
    assert client.get(f"{ITEMS}{item_id}", headers=headers).json()["category"] == (
        "tops"
    )


def test_users_cannot_see_or_change_each_others_items(
    client: TestClient, db: Session
) -> None:
    alice = new_user_headers(client, db)
    bob = new_user_headers(client, db)
    alice_item = client.post(ITEMS, headers=alice, json=SHIRT).json()
    bob_item = client.post(ITEMS, headers=bob, json=SHIRT).json()
    alice_url = f"{ITEMS}{alice_item['id']}"

    r = client.get(ITEMS, headers=bob)
    assert [i["id"] for i in r.json()["data"]] == [bob_item["id"]]
    assert r.json()["count"] == 1

    assert client.get(alice_url, headers=bob).status_code == 404
    assert client.patch(alice_url, headers=bob, json={"name": "x"}).status_code == 404
    assert client.delete(alice_url, headers=bob).status_code == 404

    r = client.get(alice_url, headers=alice)
    assert r.status_code == 200
    assert r.json() == alice_item

    assert client.get(ITEMS).status_code == 401


def test_list_filters_search_and_sort(client: TestClient, db: Session) -> None:
    headers = new_user_headers(client, db)
    shirt = client.post(ITEMS, headers=headers, json=SHIRT | {"brand": "50%_off"})
    boots = client.post(
        ITEMS,
        headers=headers,
        json={
            "name": "army boots",
            "category": "shoes",
            "colors": ["brown", "white"],
            "seasons": ["winter"],
            "favorite": True,
        },
    )
    shirt_id, boots_id = shirt.json()["id"], boots.json()["id"]

    def ids(**params: Any) -> list[str]:
        r = client.get(ITEMS, headers=headers, params=params)
        assert r.status_code == 200
        assert r.json()["count"] == len(r.json()["data"])
        return [item["id"] for item in r.json()["data"]]

    assert ids() == [boots_id, shirt_id]
    assert ids(sort="oldest") == [shirt_id, boots_id]
    assert ids(sort="name") == [boots_id, shirt_id]
    assert ids(category="tops", type="T-Shirt") == [shirt_id]
    assert ids(color="white") == [boots_id, shirt_id]
    assert ids(color="white", season="winter") == [boots_id]
    assert ids(favorite=True) == [boots_id]
    assert ids(favorite=False) == [shirt_id]
    assert ids(q="BLUE") == [shirt_id]
    # % and _ are searched as plain characters, not as SQL wildcards.
    assert ids(q="50%_") == [shirt_id]
    assert ids(q="5_%") == []
    assert ids(style="casual") == []

    r = client.get(ITEMS, headers=headers, params={"limit": 1, "skip": 1})
    assert r.json()["count"] == 2
    assert [item["id"] for item in r.json()["data"]] == [shirt_id]
    assert client.get(ITEMS, headers=headers, params={"sort": "x"}).status_code == 422


def test_archived_item_can_be_filtered_and_restored(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)
    item = client.post(ITEMS, headers=headers, json=SHIRT).json()
    assert item["archived"] is False

    def count(**params: Any) -> int:
        count: int = client.get(ITEMS, headers=headers, params=params).json()["count"]
        return count

    for archived in (True, False):
        r = client.patch(
            f"{ITEMS}{item['id']}", headers=headers, json={"archived": archived}
        )
        assert r.status_code == 200
        assert r.json()["archived"] is archived
        assert (count(archived=True), count(archived=False)) == (
            int(archived),
            int(not archived),
        )
        # Without the filter, archived items are listed too: saved looks need them.
        assert count() == 1
