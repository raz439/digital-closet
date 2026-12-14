import logging
import time

logger = logging.getLogger(__name__)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    while True:
        logger.info("waiting for jobs")
        time.sleep(5)


if __name__ == "__main__":
    main()
