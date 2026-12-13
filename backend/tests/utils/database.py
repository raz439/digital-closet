import ipaddress
import os
import socket

from sqlalchemy.dialects.postgresql.psycopg import PGDialect_psycopg
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

ERROR = "TEST_DATABASE_URL must target a separate disposable PostgreSQL database ending in _test"


def database_target(uri: str) -> tuple[str, int, str]:
    # Use the same driver parsing as the application, including query overrides
    # and URL decoding. Credentials and connection options are not identity.
    url = make_url(uri.replace("postgres://", "postgresql://", 1))
    if url.get_backend_name() != "postgresql":
        raise ValueError("PostgreSQL required")
    _, options = PGDialect_psycopg().create_connect_args(url)
    if options.get("service") or os.environ.get("PGSERVICE"):
        raise ValueError("Service targets cannot be verified")
    host = (
        options.get("hostaddr")
        or os.environ.get("PGHOSTADDR")
        or options.get("host")
        or os.environ.get("PGHOST")
    )
    port = options.get("port") or os.environ.get("PGPORT") or 5432
    database = options.get("dbname")
    if not isinstance(host, str) or not host or "," in host or host.startswith("/"):
        raise ValueError("An explicit single TCP host is required")
    if not isinstance(database, str) or not database:
        raise ValueError("An explicit database is required")
    return host.lower().rstrip("."), int(port), database


def host_addresses(host: str, port: int) -> set[str]:
    addresses = set()
    for result in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM):
        address = ipaddress.ip_address(result[4][0])
        addresses.add("loopback" if address.is_loopback else str(address))
    return addresses


def validate_test_database(development_url: str, test_url: str | None) -> str:
    try:
        if not test_url:
            raise ValueError("Missing test URL")
        dev_host, dev_port, dev_name = database_target(development_url)
        test_host, test_port, test_name = database_target(test_url)
        if not test_name.endswith("_test"):
            raise ValueError("Not disposable")
        if (dev_name, dev_port) == (test_name, test_port) and (
            dev_host == test_host
            or host_addresses(dev_host, dev_port) & host_addresses(test_host, test_port)
        ):
            raise ValueError("Same database")
    except ArgumentError, ValueError, TypeError, OSError:
        # Never include a connection URL or credentials in a failure.
        raise RuntimeError(ERROR) from None
    return test_url
