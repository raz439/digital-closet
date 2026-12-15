FROM python:3.14-slim

COPY --from=ghcr.io/astral-sh/uv:0.13.15 /uv /uvx /bin/
ENV PYTHONUNBUFFERED=1 UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
WORKDIR /app
ENV PATH="/app/.venv/bin:$PATH"

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project
COPY app ./app
COPY tests ./tests
COPY scripts ./scripts
RUN python scripts/check_shell_scripts.py
COPY alembic.ini LICENSE ./
# Shared taxonomy from the repository root; Compose passes it as a named build context.
COPY --from=taxonomy clothing.json /taxonomy/clothing.json
RUN uv sync --frozen

EXPOSE 8000
CMD ["fastapi", "run", "app/main.py", "--host", "0.0.0.0", "--port", "8000"]
