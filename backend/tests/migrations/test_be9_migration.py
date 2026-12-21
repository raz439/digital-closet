from datetime import date

from alembic import command
from sqlalchemy import Engine, inspect, text
from sqlmodel import Session, select

from app.models import CalendarEntry, ClothingItem, Outfit, OutfitItem
from tests.utils.migrations import BE2, BE9_TABLES, HEAD, migration_config
from tests.utils.user import create_random_user


def test_downgrade_drops_only_the_looks_tables(empty_database: Engine) -> None:
    with migration_config(empty_database) as config:
        command.upgrade(config, HEAD)
    with Session(empty_database) as session:
        owner = create_random_user(session)
        item = ClothingItem(owner_id=owner.id, name="Tee", category="tops")
        outfit = Outfit(
            owner_id=owner.id, name="Look", occasion="work", season="all year"
        )
        session.add_all([item, outfit])
        session.flush()
        session.add(
            OutfitItem(
                outfit_id=outfit.id,
                clothing_item_id=item.id,
                position=0,
                x=0.5,
                y=0.5,
                scale=1,
                rotation=0,
                z_index=0,
            )
        )
        session.add(CalendarEntry(outfit_id=outfit.id, day=date(2027, 1, 5)))
        session.commit()
        item_id = item.id

    with migration_config(empty_database) as config:
        command.downgrade(config, BE2)
    with empty_database.connect() as connection:
        assert not set(BE9_TABLES) & set(inspect(connection).get_table_names())
        assert (
            connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            == BE2
        )
    with Session(empty_database) as session:
        assert session.exec(select(ClothingItem.id)).all() == [item_id]

    with migration_config(empty_database) as config:
        command.upgrade(config, HEAD)
        command.check(config)
