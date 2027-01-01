# From the root of the repository: docker build --build-context audio=src/audio voice
FROM python:3.13-slim
LABEL org.opencontainers.image.source="https://github.com/VEAF/VEAF-Academy"
LABEL org.opencontainers.image.licenses="GPL-3.0-only"
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH" \
    OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MALLOC_ARENA_MAX=2 \
    VOICE_SENTENCES=/app/sentences.json VOICE_CACHE=/cache
# Its folder first: with `ADD`, it would get the rights of the files.
WORKDIR /app/model
# The model is too big for Git. Where it comes from, and who must be named: see README.md.
ADD --checksum=sha256:108bce68edc7fa62f42476efa2c1373b5866ee3166d3b75e860cf0fbb5e115f8 --chmod=644 https://github.com/VEAF/VEAF-Academy/releases/download/voice-1/academy-voice.onnx ./
ADD --checksum=sha256:788d05f615f5a8d085fd321fce69b80aa5260ed4eab076e5d6030466e32f6de7 --chmod=644 https://github.com/VEAF/VEAF-Academy/releases/download/voice-1/academy-voice.onnx.json ./
# Two wingmen: the voice « upmc » of Piper, as it is, under CC BY-SA 4.0.
ADD --checksum=sha256:5fb1f33170653efe62f5d209d7c89743c5402e24e6010cb0b66cd39ec836e315 --chmod=644 https://huggingface.co/rhasspy/piper-voices/resolve/8d2c956a41f53fda9e69322732b123196795ab29/fr/fr_FR/upmc/medium/fr_FR-upmc-medium.onnx ./
ADD --checksum=sha256:ee6df9a4ee72b042c0f8dc666bf3045c8a0c126c71b7bc5e45d2c61bcbdf8954 --chmod=644 https://huggingface.co/rhasspy/piper-voices/resolve/8d2c956a41f53fda9e69322732b123196795ab29/fr/fr_FR/upmc/medium/fr_FR-upmc-medium.onnx.json ./
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
COPY LICENSE README.md ./
COPY academy_voice academy_voice
COPY --from=audio sentences.json ./
RUN useradd --no-create-home --shell /usr/sbin/nologin speaker && mkdir /cache && chown speaker /cache
USER speaker
VOLUME /cache
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/voice/health', timeout=4)"]
CMD ["uvicorn", "academy_voice.main:create", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
