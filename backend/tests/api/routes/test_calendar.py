from typing import Any

from fastapi.testclient import TestClient
from sqlmodel import Session

from tests.api.routes.test_outfits import (
    CALENDAR,
    OUTFITS,
    add_item,
    look,
    new_user_headers,
)


def add_look(client: TestClient, headers: dict[str, str]) -> str:
    r = client.post(OUTFITS, headers=headers, json=look(add_item(client, headers)))
    assert r.status_code == 201
    return str(r.json()["id"])


def plan(client: TestClient, headers: dict[str, str], outfit_id: str, day: str) -> Any:
    return client.post(
        CALENDAR, headers=headers, json={"outfit_id": outfit_id, "day": day}
    )


def test_a_day_holds_several_looks_but_each_only_once(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)
    office, weekend = add_look(client, headers), add_look(client, headers)

    r = plan(client, headers, office, "2027-01-05")
    assert r.status_code == 201
    first = r.json()
    assert first["outfit_id"] == office and first["day"] == "2027-01-05"
    second = plan(client, headers, weekend, "2027-01-05").json()
    third = plan(client, headers, office, "2027-02-01").json()

    r = plan(client, headers, office, "2027-01-05")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "conflict"

    r = client.get(CALENDAR, headers=headers)
    assert r.json()["count"] == 3
    assert r.json()["data"] == [first, second, third]
    r = client.get(
        CALENDAR, headers=headers, params={"start": "2027-01-01", "end": "2027-01-31"}
    )
    assert r.json()["data"] == [first, second]

    r = client.delete(f"{CALENDAR}{first['id']}", headers=headers)
    assert r.status_code == 200
    assert client.get(f"{OUTFITS}{office}", headers=headers).status_code == 200
    r = client.get(CALENDAR, headers=headers)
    assert r.json()["data"] == [second, third]

    # Deleting a look takes it off every day.
    assert client.delete(f"{OUTFITS}{office}", headers=headers).status_code == 200
    assert client.get(CALENDAR, headers=headers).json()["data"] == [second]

    assert client.delete(f"{CALENDAR}{first['id']}", headers=headers).status_code == 404
    assert plan(client, headers, office, "2027-01-06").status_code == 404
    assert plan(client, headers, weekend, "not-a-day").status_code == 422


def test_users_cannot_see_or_change_each_others_calendar(
    client: TestClient, db: Session
) -> None:
    alice = new_user_headers(client, db)
    bob = new_user_headers(client, db)
    alice_look = add_look(client, alice)
    alice_entry = plan(client, alice, alice_look, "2027-01-05").json()

    assert client.get(CALENDAR, headers=bob).json() == {"data": [], "count": 0}
    assert plan(client, bob, alice_look, "2027-01-06").status_code == 404
    r = client.delete(f"{CALENDAR}{alice_entry['id']}", headers=bob)
    assert r.status_code == 404

    assert client.get(CALENDAR, headers=alice).json()["data"] == [alice_entry]
    assert client.get(CALENDAR).status_code == 401
