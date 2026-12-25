"""Signing in to Telegram from the panel, for a server where nobody types in a terminal.

The phone number, code and password are handed to Telegram and never stored or logged.
"""

import asyncio
import re

from telethon import errors

from .text import normalize


class AccountError(Exception):
    """What went wrong, as a code the panel translates."""


def digits(value: str) -> str:
    """Persian digits, spaces and dashes are all fine to type."""
    return re.sub(r"[\s()-]", "", normalize(value))


class Account:
    def __init__(self, client, on_ready):
        self.client, self.on_ready = client, on_ready
        self.state = "connecting"  # then "signed_out", "code", "password" and "ready"
        self.phone = self.code_hash = None
        self.lock = asyncio.Lock()

    async def start(self) -> None:
        async with self.lock:
            if self.state == "ready":
                return
            if await self.client.is_user_authorized():
                await self._ready()
            elif self.state == "connecting":
                self.state = "signed_out"

    async def _ready(self) -> None:
        await self.on_ready()
        self.state = "ready"
        self.phone = self.code_hash = None

    def _expect(self, *states: str) -> None:
        if self.state not in states:
            raise AccountError("step")

    async def send_code(self, phone: str) -> None:
        async with self.lock:
            self._expect("signed_out", "code", "password")
            phone = digits(phone)
            if not re.fullmatch(r"\+?\d{7,15}", phone):
                raise AccountError("phone")
            try:
                sent = await self.client.send_code_request(phone)
            except errors.FloodWaitError as error:
                raise AccountError("flood") from error
            except (errors.PhoneNumberInvalidError, errors.PhoneNumberBannedError) as error:
                raise AccountError("phone") from error
            self.phone, self.code_hash, self.state = phone, sent.phone_code_hash, "code"

    async def sign_in(self, code: str) -> None:
        async with self.lock:
            self._expect("code")
            try:
                await self.client.sign_in(self.phone, digits(code), phone_code_hash=self.code_hash)
            except errors.SessionPasswordNeededError:
                self.state = "password"
                return
            except errors.FloodWaitError as error:
                raise AccountError("flood") from error
            except (errors.PhoneCodeInvalidError, errors.PhoneCodeExpiredError, errors.PhoneCodeEmptyError) as error:
                raise AccountError("code") from error
            await self._ready()

    async def check_password(self, password: str) -> None:
        async with self.lock:
            self._expect("password")
            try:
                await self.client.sign_in(password=password)
            except errors.FloodWaitError as error:
                raise AccountError("flood") from error
            except errors.PasswordHashInvalidError as error:
                raise AccountError("password") from error
            await self._ready()
