import pytest

from sohrab.match import clean_rule
from sohrab.store import Store


@pytest.fixture
def store(tmp_path):
    store = Store(tmp_path / "test.db")
    yield store
    store.close()


@pytest.fixture
def message():
    def make(text="متن", **more):
        base = {"id": 1, "chat_id": -1001, "chat": "گروه", "date": 1_800_000_000, "sender_id": 7}
        base |= {
            "sender": "علی",
            "sender_username": "Ali_Test",
            "text": text,
            "kind": "text",
            "link": "https://t.me/c/1/1",
        }
        return base | more

    return make


@pytest.fixture
def rule():
    return lambda **more: clean_rule({"name": "قانون", **more})
