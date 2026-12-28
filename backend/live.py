"""Low-latency hints only. All project data still comes from authenticated HTTP."""

import asyncio, json, time
from uuid import UUID, uuid5
from fastapi import WebSocket, WebSocketDisconnect, HTTPException
from fastapi.concurrency import run_in_threadpool
from portal import db_transaction, get_project_row

rooms = {}


def authorized(pid, key):
    with db_transaction() as conn:
        get_project_row(conn, pid, key)


async def broadcast(pid, event, exclude=None):
    for socket, queue in tuple(rooms.get(pid, {}).items()):
        if socket != exclude and not queue.full():
            queue.put_nowait(event)


async def live(websocket: WebSocket, project_id: UUID):
    ws = websocket
    if (
        ws.headers.get("origin") not in ws.app.state.origins
        or len(rooms.get(project_id, {})) >= 50
    ):
        await ws.close(1008)
        return
    await ws.accept()
    sender = None
    try:
        raw = await asyncio.wait_for(ws.receive_text(), 5)
        if len(raw) > 256:
            raise ValueError()
        data = json.loads(raw)
        key = data["token"]
        if not isinstance(key, str) or len(key) != 43:
            raise ValueError()
        sid = UUID(data["session"])
        await run_in_threadpool(authorized, project_id, key)
        queue = asyncio.Queue(24)
        rooms.setdefault(project_id, {})[ws] = queue

        async def send():
            while True:
                await ws.send_json(await queue.get())

        sender = asyncio.create_task(send())
        queue.put_nowait({"type": "ready"})
        identity = str(uuid5(project_id, str(sid)))
        last_check = time.monotonic()
        last_move = 0
        while True:
            if time.monotonic() - last_check >= 15:
                await run_in_threadpool(authorized, project_id, key)
                last_check = time.monotonic()
            try:
                raw = await asyncio.wait_for(
                    ws.receive_text(), max(0.1, 15 - (time.monotonic() - last_check))
                )
            except asyncio.TimeoutError:
                continue
            if len(raw) > 256:
                raise ValueError()
            if time.monotonic() - last_move < 0.08:
                continue
            last_move = time.monotonic()
            move = json.loads(raw)
            if not isinstance(move, dict):
                raise ValueError()
            # No free-form strings, user data, keys or keystrokes in cursor events.
            if all(
                type(move.get(k)) is int and 0 <= move[k] <= 1000
                for k in ("x", "y", "tab")
            ):
                await broadcast(
                    project_id,
                    dict(
                        type="cursor",
                        id=identity,
                        x=move["x"],
                        y=move["y"],
                        tab=move["tab"],
                    ),
                    ws,
                )
    except (
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
        WebSocketDisconnect,
        HTTPException,
        RuntimeError,
        asyncio.TimeoutError,
    ):
        pass
    finally:
        room = rooms.get(project_id, {})
        room.pop(ws, None)
        if not room:
            rooms.pop(project_id, None)
        if sender:
            sender.cancel()
            await asyncio.gather(sender, return_exceptions=True)
        try:
            await ws.close(1008)
        except (RuntimeError, WebSocketDisconnect):
            pass
