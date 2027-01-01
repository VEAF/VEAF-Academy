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
# Letters in a sentence made of pieces. The memory that Piper takes grows with the length.
LONGEST = 220
# The same for a wingman, whose voice may be made up to 10 % longer first: see `WINGMEN` in `speech.py`.
LONGEST_WINGMAN = 200
# What one visitor may have in progress or waiting. The app asks for one sentence at a time, but may leave it.
MOST_PER_VISITOR = 3
