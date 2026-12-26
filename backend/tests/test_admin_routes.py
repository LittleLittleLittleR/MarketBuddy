import logging

import pytest
from fastapi.testclient import TestClient
from loguru import logger
from starlette.websockets import WebSocketDisconnect
from uvicorn.logging import AccessFormatter

from app.main import app
from app.routers import websocket_router
from app.routers.test import router as dev_router
from app.utils.log_redaction import RedactTokenFilter

# no `with` block, so the lifespan schedulers never start
client = TestClient(app)

DEV_ROUTES = [
    (method, route.path.replace("{ticker}", "AAPL").replace("{user_id}", "someone"))
    for route in dev_router.routes
    for method in sorted(route.methods)
]
ADMIN_ROUTES = DEV_ROUTES + [("POST", "/api/admin/trigger-monthly-digest")]


@pytest.mark.parametrize("method,path", ADMIN_ROUTES)
@pytest.mark.parametrize("headers", [{}, {"X-Admin-Secret": "wrong"}, {"X-Admin-Secret": b"\xe9"}])
def test_rejects_missing_or_wrong_secret(method, path, headers):
    assert client.request(method, path, headers=headers).status_code == 403


def test_dev_route_works_with_secret():
    response = client.post(
        "/api/test/trigger-broadcast",
        json={},
        headers={"X-Admin-Secret": "test-admin-secret"},
    )
    assert response.status_code == 200
    assert response.json()["status"] == "skipped"


def test_token_is_redacted_from_uvicorn_logs():
    record = logging.LogRecord(
        "uvicorn.error", logging.INFO, "", 0,
        '%s - "WebSocket %s" [accepted]', ("1.2.3.4", "/ws/prices?token=abc.def&x=1"), None,
    )
    assert RedactTokenFilter().filter(record)
    assert record.getMessage() == '1.2.3.4 - "WebSocket /ws/prices?token=[REDACTED]&x=1" [accepted]'


def test_redacted_access_log_still_formats():
    # uvicorn's access formatter unpacks record.args, so the filter must keep all five
    record = logging.LogRecord(
        "uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
        ("1.2.3.4", "GET", "/api/email/unsubscribe?token=abc.def", "1.1", 200), None,
    )
    assert RedactTokenFilter().filter(record)
    line = AccessFormatter("%(client_addr)s %(request_line)s", use_colors=False).format(record)
    assert line == "1.2.3.4 GET /api/email/unsubscribe?token=[REDACTED] HTTP/1.1"


def test_login_token_never_reaches_app_logs(monkeypatch):
    # guards the wiring: the filters are installed, and the handshake log omits the token
    for name in ("uvicorn.error", "uvicorn.access"):
        assert any(isinstance(f, RedactTokenFilter) for f in logging.getLogger(name).filters)

    # reject the login locally instead of calling Supabase
    async def no_supabase():
        raise RuntimeError("offline")

    monkeypatch.setattr(websocket_router, "get_supabase", no_supabase)

    lines = []
    sink = logger.add(lines.append, format="{message}")
    try:
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect("/ws/prices?token=FAKETOKEN"):
                pass
    finally:
        logger.remove(sink)
    assert any("HANDSHAKE_ATTEMPT" in line for line in lines)
    assert not any("FAKETOKEN" in line for line in lines)
