"""The voice of VEAF-Academy, on demand. GPL-3.0: nothing outside of `voice/` may import it."""

import os

# ONNX Runtime sends how it is used to its makers. Read when it is loaded, so it is here.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"
