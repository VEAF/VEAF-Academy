"""What the service may use. The same limits are in `deploy/docker-compose.yml`."""

import os
from pathlib import Path

MODEL = Path(os.environ.get("VOICE_MODEL", "model/academy-voice.onnx"))
SENTENCES = Path(os.environ.get("VOICE_SENTENCES", "../src/audio/sentences.json"))
CACHE = Path(os.environ.get("VOICE_CACHE", ".cache"))
CACHE_BYTES = int(os.environ.get("VOICE_CACHE_MB", "1024")) * 1024 * 1024

# Two sentences at a time, one core each.
AT_ONCE = 2
# The app waits for two seconds: whoever comes after these would wait for nothing.
WAITING = 8
MOST_PIECES = 12
