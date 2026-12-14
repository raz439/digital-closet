import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize("ending", [b"\n", b"\r\n", b"\r"])
def test_shell_line_ending_check(tmp_path: Path, ending: bytes) -> None:
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    checker = scripts / "check_shell_scripts.py"
    shutil.copyfile(BACKEND / "scripts/check_shell_scripts.py", checker)
    # Scan nested shell scripts anywhere in the backend, not only scripts/.
    nested = tmp_path / "tools/nested"
    nested.mkdir(parents=True)
    (nested / "example.sh").write_bytes(ending.join([b"#!/bin/sh", b"exit 0", b""]))

    result = subprocess.run(
        [sys.executable, str(checker)], capture_output=True, text=True, check=False
    )

    assert result.returncode == (0 if ending == b"\n" else 1)
    if ending != b"\n":
        assert "example.sh" in result.stderr


@pytest.mark.parametrize(
    ("migration_status", "init_status", "expected_commands"),
    [
        (0, 0, ["alembic upgrade head", "python -m app.initial_data"]),
        (23, 0, ["alembic upgrade head"]),
        (0, 29, ["alembic upgrade head", "python -m app.initial_data"]),
    ],
)
def test_prestart_order_and_failure(
    tmp_path: Path,
    migration_status: int,
    init_status: int,
    expected_commands: list[str],
) -> None:
    bash = shutil.which("bash")
    if os.name == "nt" or bash is None:
        pytest.skip("Run Bash startup checks in Docker or on a host with POSIX Bash")
    log = tmp_path / "commands.log"
    for name, status in [("alembic", migration_status), ("python", init_status)]:
        command = tmp_path / name
        command.write_text(
            f'#!/bin/sh\nprintf "%s\\n" "{name} $*" >> "$STARTUP_LOG"\nexit {status}\n',
            encoding="utf-8",
            newline="\n",
        )
        command.chmod(0o755)
    result = subprocess.run(
        [bash, "scripts/prestart.sh"],
        cwd=BACKEND,
        env={
            **os.environ,
            "PATH": f"{tmp_path}{os.pathsep}{os.environ['PATH']}",
            "STARTUP_LOG": str(log),
        },
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == (migration_status or init_status), result.stderr
    assert log.read_text().splitlines() == expected_commands
