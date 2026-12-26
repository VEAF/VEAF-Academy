"""The flights that `tools/try_accounts.py` keeps on this PC: never on the real server."""

import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).parents[2]
PAGE = "<html><head><title>x</title></head></html>"
ORIGIN = {"Origin": "http://localhost:5226"}
OTHER = {"Origin": "https://other.example"}


@pytest.fixture
def trial(browser, monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "path", [str(ROOT / "tools"), *sys.path])
    import try_accounts

    from accounts.main import app

    monkeypatch.setattr(try_accounts, "FLIGHTS", tmp_path / "flights")
    return (
        try_accounts,
        TestClient(try_accounts.with_flights(app, PAGE), headers=ORIGIN),
        tmp_path / "flights",
    )


def test_the_tool_keeps_each_flight_in_its_file(trial):
    tool, client, folder = trial
    assert f'content="{tool.FLIGHTS_PATH}"' in client.get("/").text
    for entries in ([], [1]):
        assert client.put(f"{tool.FLIGHTS_PATH}/a-flight", json={"entries": entries}).status_code == 204
    assert [x.name for x in folder.iterdir()] == ["a-flight.json"]
    assert json.loads((folder / "a-flight.json").read_text(encoding="utf-8")) == {"entries": [1]}
    # The service is still behind it.
    assert client.get("/api/health").status_code == 200


def test_the_tool_refuses_another_site_and_strange_names(trial):
    tool, client, folder = trial
    put = client.put
    assert put(f"{tool.FLIGHTS_PATH}/x", json={}, headers=OTHER).status_code == 403
    assert put(f"{tool.FLIGHTS_PATH}/..%5Cx", json={}).status_code in (403, 404)
    assert put(f"{tool.FLIGHTS_PATH}/x.y", json={}).status_code == 403
    assert put(f"{tool.FLIGHTS_PATH}/x", content=b"{").status_code == 422
    assert put(f"{tool.FLIGHTS_PATH}/x", content=b" " * (tool.LARGEST_FLIGHT + 1)).status_code == 413
    assert not folder.exists()


def test_the_real_service_has_no_such_address(browser, trial):
    tool, _, folder = trial
    pilot = browser()
    for path in (tool.FLIGHTS_PATH, f"/api{tool.FLIGHTS_PATH}"):
        for method in ("GET", "PUT", "POST"):
            assert pilot.request(method, f"{path}/x", json={}).status_code == 404
    assert not folder.exists()


def test_what_is_put_online_knows_nothing_of_it(trial):
    """The page has no address to send to, and the tool goes into neither image."""
    tool, _, _ = trial
    name = tool.FLIGHTS_PATH.strip("/").replace("/", "-")
    assert name not in (ROOT / "index.html").read_text(encoding="utf-8")
    for path in (ROOT / "server" / "accounts").glob("*.py"):
        assert tool.FLIGHTS_PATH not in path.read_text(encoding="utf-8")
    assert tool.FLIGHTS_PATH not in (ROOT / "nginx.conf").read_text(encoding="utf-8")
    for ignored in (".gitignore", ".dockerignore"):
        assert "trial-flights/" in (ROOT / ignored).read_text(encoding="utf-8").splitlines()
