import logging
from unittest.mock import patch

import pytest

from app.worker import main


def test_worker_logs_and_waits_five_seconds(caplog: pytest.LogCaptureFixture) -> None:
    with (
        caplog.at_level(logging.INFO),
        patch("app.worker.time.sleep", side_effect=[None, KeyboardInterrupt]) as sleep,
    ):
        with pytest.raises(KeyboardInterrupt):
            main()
    assert [call.args for call in sleep.call_args_list] == [(5,), (5,)]
    assert caplog.messages == ["waiting for jobs", "waiting for jobs"]
