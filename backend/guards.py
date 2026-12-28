"""Bound memory for JSON (including chunked requests) and throttle expensive public operations."""

from collections import OrderedDict, deque
from threading import Lock
from time import monotonic
from starlette.responses import JSONResponse


class RequestGuard:
    def __init__(self, app):
        self.app = app
        self.clients = OrderedDict()
        self.lock = Lock()

    def admitted(self, key, limit):
        now = monotonic()
        with self.lock:
            log = self.clients.pop(key, deque())
            self.clients[key] = log
            if len(self.clients) > 4096:
                self.clients.popitem(last=False)
            while log and log[0] <= now - 60:
                log.popleft()
            if len(log) >= limit:
                return False
            log.append(now)
            return True

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in {
            "POST",
            "PUT",
            "DELETE",
            "PATCH",
        }:
            return await self.app(scope, receive, send)
        path = scope["path"].rstrip("/")
        limit = {"/api/accounts/login":10,"/api/accounts/register":5,"/api/design":6,"/api/analyze": 12, "/api/extract": 20, "/api/projects": 45}.get(path)
        if path.endswith("/discussion"):
            path,limit="/api/discussion",30
        if path.endswith("/design"):
            path,limit="/api/design",6
        if limit and not self.admitted(
            ((scope.get("client") or ["unknown"])[0], path), limit
        ):
            return await JSONResponse(
                {"detail": "Please wait a minute before retrying."},
                429,
                headers={"Retry-After": "60"},
            )(scope, receive, send)
        if path == "/api/extract" or (scope["method"]=="POST" and path.endswith(("/images","/documents"))):
            return await self.app(scope, receive, send)
        body = bytearray()
        while True:
            msg = await receive()
            if msg["type"] == "http.disconnect":
                return
            body.extend(msg.get("body", b""))
            if len(body) > 512 * 1024:
                return await JSONResponse({"detail": "Request exceeds 512 KiB."}, 413)(
                    scope, receive, send
                )
            if not msg.get("more_body"):
                break
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        return await self.app(scope, replay, send)
