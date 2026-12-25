"""Signing in to the panel of a server: one password, sessions and a limit on guessing."""

import hashlib
import hmac
import secrets
import time

from .store import Store

SESSION_DAYS = 30
TRIES, WINDOW = 5, 900  # wrong passwords allowed from one address in 15 minutes


class Password:
    def __init__(self, password: str):
        self.salt = secrets.token_bytes(16)
        self.hash = self._hash(password)
        self.key = password.encode()

    def _hash(self, password: str) -> bytes:
        return hashlib.scrypt(password.encode(errors="replace"), salt=self.salt, n=2**14, r=8, p=1)

    def check(self, password: str) -> bool:
        return hmac.compare_digest(self._hash(password), self.hash)


class Sessions:
    """Only a fingerprint of each token is kept. It depends on the password, so a new password ends them all."""

    def __init__(self, store: Store, password: Password):
        self.store, self.password = store, password

    def _print(self, token: str) -> str:
        return hmac.new(self.password.key, token.encode(errors="replace"), hashlib.sha256).hexdigest()

    def start(self) -> str:
        token, now = secrets.token_urlsafe(32), int(time.time())
        self.store.write("DELETE FROM sessions WHERE expires <= ?", (now,))
        self.store.write("INSERT INTO sessions VALUES (?, ?)", (self._print(token), now + SESSION_DAYS * 86400))
        return token

    def valid(self, token: str) -> bool:
        found = self.store.db.execute(
            "SELECT 1 FROM sessions WHERE print = ? AND expires > ?", (self._print(token), int(time.time()))
        )
        return bool(token) and found.fetchone() is not None

    def end(self, token: str) -> None:
        self.store.write("DELETE FROM sessions WHERE print = ?", (self._print(token),))


class Limiter:
    def __init__(self, now=time.monotonic):
        self.now, self.failures = now, {}

    def allowed(self, address: str) -> bool:
        recent = [t for t in self.failures.get(address, []) if self.now() - t < WINDOW]
        self.failures[address] = recent
        return len(recent) < TRIES

    def failed(self, address: str) -> None:
        if len(self.failures) > 10_000:  # many addresses at once must not fill the memory
            self.failures.clear()
        self.failures.setdefault(address, []).append(self.now())
