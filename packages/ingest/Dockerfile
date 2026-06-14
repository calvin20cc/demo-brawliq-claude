# BrawlIQ ingest worker. Built/deployed by Story 1.8's CI; runs on a cron schedule.
FROM python:3.12-slim

# uv: fast, reproducible installs (the project's chosen Python package manager).
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

WORKDIR /app

# Install dependencies first (layer-cached) then the package itself.
COPY pyproject.toml README.md ./
COPY ingest ./ingest
RUN uv pip install --system --no-cache .

# Default entrypoint — overridden by the cron workflow with --source/--since args.
ENTRYPOINT ["python", "-m", "ingest.run"]
CMD ["--help"]
