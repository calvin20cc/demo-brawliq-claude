# BrawlIQ ML service. Built/deployed to Railway or Fly.io (AR30).
FROM python:3.12-slim

# Pin uv to a known version for reproducible builds.
COPY --from=ghcr.io/astral-sh/uv:0.11.19 /uv /usr/local/bin/uv

WORKDIR /app

# Install EXACTLY the versions in uv.lock (not "latest from PyPI"). The published model is a
# pickle: loading it under a different scikit-learn/xgboost than it was trained with can give
# invalid results (sklearn warns InconsistentVersionWarning), so the image must match the
# environment training ran in. Dependencies first (layer-cached), then the package.
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --frozen --no-dev --no-install-project
COPY ml_service ./ml_service
RUN uv sync --frozen --no-dev
ENV PATH="/app/.venv/bin:$PATH"

# Run as non-root user.
RUN useradd --create-home appuser
USER appuser

EXPOSE 8000

# Use the built-in Python stdlib to avoid needing curl in the slim image.
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://localhost:%s/health' % os.environ.get('PORT', '8000'))"

# Production entrypoint (--reload is for local dev only).
# Railway injects the port to listen on as $PORT; default to 8000 elsewhere. `exec` keeps
# uvicorn as PID 1 so it receives SIGTERM on deploys.
ENTRYPOINT ["sh", "-c", "exec uvicorn ml_service.api:app --host 0.0.0.0 --port ${PORT:-8000}"]
