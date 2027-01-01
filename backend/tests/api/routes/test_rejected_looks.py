import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.api.routes.test_outfits import add_item, error_fields, new_user_headers

URL = f"{settings.API_V1_STR}/rejected-looks/"


def test_rejected_looks_are_saved_replaced_and_private(
    client: TestClient, db: Session
) -> None:
    headers, other = new_user_headers(client, db), new_user_headers(client, db)
    shirt, jeans = add_item(client, headers), add_item(client, headers)
    look = {"item_ids": [shirt, jeans], "reason": "colors", "request": "Dinner"}

    r = client.put(URL, headers=headers, json=look)
    assert r.status_code == 200
    saved = r.json()
    assert saved["rejected_at"]
    assert saved == {**saved, **look, "item_ids": sorted([shirt, jeans])}
    assert client.get(URL, headers=headers).json() == {"data": [saved], "count": 1}

    # The same pieces in another order are the same look.
    client.put(URL, headers=headers, json={"item_ids": [jeans, shirt]})
    [replaced] = client.get(URL, headers=headers).json()["data"]
    assert (replaced["reason"], replaced["request"]) == (None, None)

    client.put(URL, headers=headers, json={"item_ids": [shirt]})
    looks = client.get(URL, headers=headers).json()
    assert [look["item_ids"] for look in looks["data"]] == [
        [shirt],
        replaced["item_ids"],
    ]

    assert client.get(URL, headers=other).json() == {"data": [], "count": 0}
    r = client.delete(f"{settings.API_V1_STR}/users/me", headers=headers)
    assert r.status_code == 200


def test_wrong_rejected_looks_are_refused(client: TestClient, db: Session) -> None:
    assert client.get(URL).status_code == 401
    headers, other = new_user_headers(client, db), new_user_headers(client, db)
    mine, theirs = add_item(client, headers), add_item(client, other)
    for ids in ([mine, theirs], [str(uuid.uuid4())], []):
        r = client.put(URL, headers=headers, json={"item_ids": ids})
        assert r.status_code == 422
        assert error_fields(r) == {"item_ids"}
    r = client.put(URL, headers=headers, json={"item_ids": [mine], "reason": "price"})
    assert error_fields(r) == {"reason"}
