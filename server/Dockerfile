FROM python:3.13-alpine
LABEL org.opencontainers.image.source="https://github.com/VEAF/VEAF-Academy"
LABEL org.opencontainers.image.licenses="MIT"
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH"
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
COPY . .
RUN adduser -D -H accounts && mkdir /data && chown accounts /data
USER accounts
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8000/api/health || exit 1
# One process: the attempts are counted in its memory. Only the container of the app reaches it, and gives
# one address, so it can be trusted: see `nginx.conf`.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn accounts.main:app --host 0.0.0.0 --port 8000 --no-access-log --proxy-headers --forwarded-allow-ips '*'"]
