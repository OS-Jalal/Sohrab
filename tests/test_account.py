import asyncio
from types import SimpleNamespace

import pytest
from telethon import errors

from sohrab.account import Account, AccountError


class FakeClient:
    def __init__(self, authorized=False, two_step=False):
        self.authorized, self.two_step, self.calls = authorized, two_step, []

    async def is_user_authorized(self):
        return self.authorized

    async def send_code_request(self, phone):
        self.calls.append(("phone", phone))
        return SimpleNamespace(phone_code_hash="h")

    async def sign_in(self, phone=None, code=None, *, password=None, phone_code_hash=None):
        if password is not None:
            if password != "open":
                raise errors.PasswordHashInvalidError(None)
            return
        self.calls.append(("code", phone, code, phone_code_hash))
        if code != "12345":
            raise errors.PhoneCodeInvalidError(None)
        if self.two_step:
            raise errors.SessionPasswordNeededError(None)


def account(client):
    ready = []

    async def on_ready():
        ready.append(1)

    return Account(client, on_ready), ready


def run(*steps):
    async def main():
        for step in steps:
            await step

    asyncio.run(main())


def test_the_three_steps():
    it, ready = account(FakeClient(two_step=True))
    run(it.start())
    assert it.state == "signed_out" and not ready
    run(it.send_code("+989121234567"))
    assert it.state == "code"
    run(it.sign_in("12345"))
    assert it.state == "password" and not ready
    with pytest.raises(AccountError, match="password"):
        run(it.check_password("wrong"))
    run(it.check_password("open"))
    assert it.state == "ready" and ready == [1]


def test_persian_digits_and_spaces_are_accepted():
    client = FakeClient()
    it, ready = account(client)
    run(it.start(), it.send_code("+۹۸ ۹۱۲ ۱۲۳-۴۵۶۷"), it.sign_in(" ۱۲ ۳۴۵ "))
    assert client.calls == [("phone", "+989121234567"), ("code", "+989121234567", "12345", "h")]
    assert it.state == "ready"


def test_wrong_input_stays_on_the_step():
    it, _ = account(FakeClient())
    assert it.state == "connecting"
    run(it.start())
    for bad in ("abc", "12", ""):
        with pytest.raises(AccountError, match="phone"):
            run(it.send_code(bad))
    with pytest.raises(AccountError, match="step"):
        run(it.sign_in("12345"))
    run(it.send_code("+989121234567"))
    with pytest.raises(AccountError, match="code"):
        run(it.sign_in("00000"))
    assert it.state == "code"


def test_the_listener_starts_once():
    it, ready = account(FakeClient(authorized=True))
    run(it.start(), it.start())
    assert it.state == "ready" and ready == [1]
    with pytest.raises(AccountError, match="step"):
        run(it.send_code("+989121234567"))


def test_a_flood_wait_is_reported():
    class Slow(FakeClient):
        async def send_code_request(self, phone):
            raise errors.FloodWaitError(None, capture=60)

    it, _ = account(Slow())
    with pytest.raises(AccountError, match="flood"):
        run(it.start(), it.send_code("+989121234567"))
