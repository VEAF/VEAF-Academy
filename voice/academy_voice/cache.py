"""The sounds already made, on the disk. When it is full, those that nobody has asked for lately go first."""

import contextlib
import os
import threading
from pathlib import Path


class Cache:
    def __init__(self, folder: Path, most_bytes: int) -> None:
        self._folder = folder
        self._most = most_bytes
        self._lock = threading.Lock()
        folder.mkdir(parents=True, exist_ok=True)
        for cut in folder.glob("*.part"):
            cut.unlink(missing_ok=True)
        self._size = sum(x.stat().st_size for x in folder.glob("*.mp3"))

    def get(self, key: str) -> bytes | None:
        path = self._folder / f"{key}.mp3"
        try:
            sound = path.read_bytes()
            os.utime(path)
        except OSError:
            return None
        return sound

    def put(self, key: str, sound: bytes) -> None:
        """A full disk must not stop the voice: the sound is only not kept."""
        path = self._folder / f"{key}.mp3"
        part = path.with_suffix(".part")
        with self._lock:
            try:
                before = path.stat().st_size if path.exists() else 0
                part.write_bytes(sound)
                part.replace(path)
            except OSError:
                part.unlink(missing_ok=True)
                return
            self._size += len(sound) - before
            if self._size > self._most:
                self._make_room()

    def _make_room(self) -> None:
        """Down to 90 %, so that it is not done again for each sound."""
        known = []
        for x in self._folder.glob("*.mp3"):
            with contextlib.suppress(OSError):
                known.append((x.stat().st_mtime, x.stat().st_size, x))
        self._size = sum(size for _, size, _ in known)
        for _, size, path in sorted(known, key=lambda x: x[0]):
            if self._size <= self._most * 0.9:
                return
            path.unlink(missing_ok=True)
            self._size -= size
