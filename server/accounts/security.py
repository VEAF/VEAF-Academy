"""Passwords, random tokens, and the count of attempts."""

import hashlib
import ipaddress
import secrets
import threading
import time
from collections import defaultdict, deque
from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

# Values advised by OWASP for argon2id: 19 MiB, 2 passes.
_hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)
# Each hash takes 19 MiB: many logins at once must not fill the memory of the container.
_turns = threading.BoundedSemaphore(3)


def hash_password(password: str) -> str:
    with _turns:
        return _hasher.hash(password)


@lru_cache
def _nobody() -> str:
    return hash_password(secrets.token_urlsafe())


def password_matches(password: str, saved: str | None) -> bool:
    """Without a saved password, it takes as long: the answer does not tell which names exist."""
    reference = saved or _nobody()
    with _turns:
        try:
            _hasher.verify(reference, password)
        except (VerificationError, InvalidHashError):
            return False
    return saved is not None


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """The tokens are long and random: a plain hash is enough."""
    return hashlib.sha256(token.encode()).hexdigest()


def network(address: str) -> str:
    """One home often has a whole IPv6 network: its addresses count as one."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    return str(ipaddress.ip_network((ip, 64), strict=False)) if ip.version == 6 else address


class Limiter:
    """At most `limit` attempts for a key in `window` seconds. In memory: the service has one process."""

    def __init__(self, limit: int, window: float) -> None:
        self.limit, self.window = limit, window
        self._hits: defaultdict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def wait(self, key: str) -> int:
        """Counts this attempt and gives 0, or gives the seconds to wait."""
        with self._lock:
            time_now = time.monotonic()
            hits = self._hits[key]
            while hits and hits[0] <= time_now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return int(hits[0] + self.window - time_now) + 1
            hits.append(time_now)
            return 0

    def purge(self) -> None:
        """Forgets the addresses whose attempts no longer count."""
        with self._lock:
            oldest = time.monotonic() - self.window
            for old in [k for k, hits in self._hits.items() if hits[-1] <= oldest]:
                del self._hits[old]

    def forget(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._hits.clear()


QUARTER = 15 * 60
login_by_name = Limiter(5, QUARTER)
login_by_network = Limiter(30, QUARTER)
sign_up_by_network = Limiter(10, 60 * 60)
link_by_network = Limiter(20, QUARTER)
discord_by_network = Limiter(20, QUARTER)
feedback_by_network = Limiter(5, 60 * 60)
feedback_in_all = Limiter(40, 60 * 60)
exams_by_pilot = Limiter(30, 60 * 60)
limiters = [
    login_by_name,
    login_by_network,
    sign_up_by_network,
    link_by_network,
    discord_by_network,
    feedback_by_network,
    feedback_in_all,
    exams_by_pilot,
]
