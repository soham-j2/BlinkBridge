import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
import time
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from .config import DB_PATH, DEMO_MODE, ROOT_DIR, STAFF_PIN, TIMINGS
from .db import Database
from .models import (
    CalibrationBody,
    HeartbeatMessage,
    PinAuthBody,
    QuestionBoardBody,
    RequestMessage,
    StatusUpdateBody,
)


def serialize_request(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "v": 1,
        "type": "request",
        "requestId": row["request_id"],
        "bedId": row["bed_id"],
        "sessionId": row.get("session_id", "default"),
        "careMode": row.get("care_mode", "hospital"),
        "category": row["category"],
        "detail": row["detail"],
        "severity": row["severity"],
        "priority": row["priority"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "status": row["status"],
        "nurseReply": row["nurse_reply"],
        "escalated": bool(row["escalated"]),
    }


def serialize_health(row: dict[str, Any]) -> dict[str, Any]:
    now = int(time.time() * 1000)
    offline_ms = TIMINGS["network"]["offlineThresholdMs"]
    return {
        "bedId": row["bed_id"],
        "sessionId": row.get("session_id", "default"),
        "careMode": row.get("care_mode", "hospital"),
        "cameraOk": bool(row["camera_ok"]),
        "faceDetected": bool(row["face_detected"]),
        "lastHeartbeat": row["last_heartbeat"],
        "online": (now - row["updated_at"]) <= offline_ms,
    }


class ConnectionManager:
    def __init__(self) -> None:
        self.patient_sockets: dict[tuple[str, str], set[WebSocket]] = {}
        self.console_sockets: dict[tuple[str, str], set[WebSocket]] = {}

    async def connect_patient(self, session_id: str, bed_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self.patient_sockets.setdefault((session_id, bed_id), set()).add(ws)

    def disconnect_patient(self, session_id: str, bed_id: str, ws: WebSocket) -> None:
        conns = self.patient_sockets.get((session_id, bed_id))
        if conns:
            conns.discard(ws)
            if not conns:
                self.patient_sockets.pop((session_id, bed_id), None)

    async def connect_console(self, session_id: str, care_mode: str, ws: WebSocket) -> None:
        await ws.accept()
        self.console_sockets.setdefault((session_id, care_mode), set()).add(ws)

    def disconnect_console(self, session_id: str, care_mode: str, ws: WebSocket) -> None:
        conns = self.console_sockets.get((session_id, care_mode))
        if conns:
            conns.discard(ws)
            if not conns:
                self.console_sockets.pop((session_id, care_mode), None)

    async def send_to_patient(self, session_id: str, bed_id: str, payload: dict[str, Any]) -> None:
        for ws in list(self.patient_sockets.get((session_id, bed_id), set())):
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect_patient(session_id, bed_id, ws)

    async def broadcast_console(self, session_id: str, care_mode: str, payload: dict[str, Any]) -> None:
        for ws in list(self.console_sockets.get((session_id, care_mode), set())):
            try:
                await ws.send_json(payload)
            except Exception:
                self.disconnect_console(session_id, care_mode, ws)


async def check_escalations(
    db: Database,
    manager: ConnectionManager,
    timings: dict[str, Any] = TIMINGS,
    now_ms: Optional[int] = None,
) -> list[dict[str, Any]]:
    """Escalate unresponded requests based on timings.json thresholds."""
    current_ms = now_ms if now_ms is not None else int(time.time() * 1000)
    p1_ms = int(timings["network"]["escalationPriority1Ms"])
    normal_ms = int(timings["network"]["escalationNormalMs"])
    escalated_list: list[dict[str, Any]] = []

    for row in db.list_requests(include_done=False):
        if row["escalated"] == 1:
            continue
        if row["status"] in ("COMING", "DONE"):
            continue
        threshold = p1_ms if row["priority"] == 1 else normal_ms
        if current_ms - row["created_at"] >= threshold:
            updated = db.mark_escalated(row["request_id"])
            if updated:
                serialized = serialize_request(updated)
                escalated_list.append(serialized)
                await manager.broadcast_console(
                    updated.get("session_id", "default"),
                    updated.get("care_mode", "hospital"),
                    {"type": "escalation_alert", "request": serialized},
                )
    return escalated_list


def create_app(db_path=DB_PATH, timings: dict[str, Any] = TIMINGS) -> FastAPI:
    db = Database(db_path)
    manager = ConnectionManager()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        stop_event = asyncio.Event()

        async def escalation_loop() -> None:
            while not stop_event.is_set():
                await check_escalations(db, manager, timings=timings)
                try:
                    await asyncio.wait_for(stop_event.wait(), timeout=1.0)
                except asyncio.TimeoutError:
                    pass

        task = asyncio.create_task(escalation_loop())
        try:
            yield
        finally:
            stop_event.set()
            await task

    app = FastAPI(title="BlinkBridge Local Server", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.db = db
    app.state.manager = manager

    @app.get("/health")
    def health() -> dict[str, Any]:
        return {
            "ok": True,
            "nurseConsolesConnected": sum(
                len(conns) for (_sid, mode), conns in manager.console_sockets.items() if mode == "hospital"
            ),
            "familyConsolesConnected": sum(
                len(conns) for (_sid, mode), conns in manager.console_sockets.items() if mode == "home"
            ),
            "patientBedsConnected": sum(len(conns) for conns in manager.patient_sockets.values()),
            "demoMode": DEMO_MODE,
            "timestamp": int(time.time() * 1000),
        }

    @app.get("/api/demo-config")
    def demo_config() -> dict[str, Any]:
        return {
            "demoMode": DEMO_MODE,
            "demoPin": STAFF_PIN if DEMO_MODE else None,
        }

    @app.get("/api/requests")
    def get_requests(
        include_done: bool = True,
        bed_id: Optional[str] = None,
        care_mode: Optional[str] = None,
        session_id: Optional[str] = None,
    ) -> dict[str, Any]:
        rows = db.list_requests(
            include_done=include_done,
            bed_id=bed_id,
            care_mode=care_mode,
            session_id=session_id,
        )
        return {"requests": [serialize_request(r) for r in rows]}

    @app.post("/api/requests/{request_id}/status")
    async def post_request_status(request_id: str, body: StatusUpdateBody) -> dict[str, Any]:
        updated = db.update_status(
            request_id=request_id,
            target_status=body.status,
            actor=body.actor,
            nurse_reply=body.nurseReply,
        )
        if updated is None:
            raise HTTPException(status_code=404, detail="Request not found")

        payload = {"type": "request_update", "request": serialize_request(updated)}
        sid = updated.get("session_id", "default")
        await manager.broadcast_console(sid, updated.get("care_mode", "hospital"), payload)
        await manager.send_to_patient(sid, updated["bed_id"], payload)
        return {"request": serialize_request(updated)}

    @app.get("/api/metrics")
    def get_metrics() -> dict[str, Any]:
        return {
            "metrics": db.get_metrics(),
            "deviceHealth": [serialize_health(h) for h in db.list_device_health()],
        }

    @app.post("/api/auth/pin")
    def auth_pin(body: PinAuthBody) -> dict[str, Any]:
        if body.pin != STAFF_PIN:
            raise HTTPException(status_code=401, detail="Invalid staff PIN")
        return {"ok": True}

    @app.post("/api/calibrations")
    def save_calibration(body: CalibrationBody) -> dict[str, Any]:
        db.save_calibration(body)
        return {"ok": True}

    @app.post("/api/question")
    async def send_question(body: QuestionBoardBody, session: str = "default") -> dict[str, Any]:
        payload = {
            "type": "question_board",
            "bedId": body.bedId,
            "question": body.question,
            "optionA": body.optionA,
            "optionB": body.optionB,
            "sentAt": int(time.time() * 1000),
        }
        await manager.send_to_patient(session, body.bedId, payload)
        return {"ok": True, "deliveredTo": len(manager.patient_sockets.get((session, body.bedId), set()))}

    @app.websocket("/ws/patient/{bed_id}")
    async def ws_patient(ws: WebSocket, bed_id: str, session: str = "default") -> None:
        await manager.connect_patient(session, bed_id, ws)
        # Restore open requests for this bed & session on connect/reload
        open_rows = db.list_requests(include_done=False, bed_id=bed_id, session_id=session)
        await ws.send_json({
            "type": "restore",
            "requests": [serialize_request(r) for r in open_rows],
        })
        try:
            while True:
                data = await ws.receive_json()
                msg_type = data.get("type")

                if msg_type == "request":
                    try:
                        data.setdefault("sessionId", session)
                        req_msg = RequestMessage.model_validate(data)
                    except ValidationError as exc:
                        await ws.send_json({"type": "error", "detail": str(exc)})
                        continue

                    row, _ = db.upsert_request(req_msg)
                    serialized = serialize_request(row)
                    await ws.send_json({"type": "request_update", "request": serialized})
                    await manager.broadcast_console(
                        session,
                        row.get("care_mode", "hospital"),
                        {"type": "request_update", "request": serialized},
                    )

                elif msg_type == "heartbeat":
                    try:
                        data.setdefault("sessionId", session)
                        hb = HeartbeatMessage.model_validate(data)
                    except ValidationError:
                        continue
                    health_row = db.record_heartbeat(hb)
                    await manager.broadcast_console(
                        session,
                        hb.careMode,
                        {
                            "type": "device_health",
                            "health": serialize_health(health_row),
                        },
                    )
        except WebSocketDisconnect:
            manager.disconnect_patient(session, bed_id, ws)

    async def handle_console_ws(ws: WebSocket, care_mode: str, session: str = "default") -> None:
        if care_mode not in ("hospital", "home"):
            await ws.close(code=1008)
            return
        await manager.connect_console(session, care_mode, ws)
        await ws.send_json({
            "type": "snapshot",
            "careMode": care_mode,
            "sessionId": session,
            "requests": [
                serialize_request(r)
                for r in db.list_requests(include_done=True, care_mode=care_mode, session_id=session)
            ],
            "deviceHealth": [
                serialize_health(h)
                for h in db.list_device_health(care_mode=care_mode, session_id=session)
            ],
        })
        try:
            while True:
                data = await ws.receive_json()
                msg_type = data.get("type")
                if msg_type == "ack_received":
                    req_id = data.get("requestId")
                    if isinstance(req_id, str):
                        updated = db.update_status(
                            req_id,
                            "RECEIVED",
                            actor="family_console" if care_mode == "home" else "nurse_console",
                        )
                        if (
                            updated
                            and updated.get("care_mode", "hospital") == care_mode
                            and updated.get("session_id", "default") == session
                        ):
                            payload = {"type": "request_update", "request": serialize_request(updated)}
                            await manager.broadcast_console(session, care_mode, payload)
                            await manager.send_to_patient(session, updated["bed_id"], payload)
                elif msg_type == "status_update":
                    req_id = data.get("requestId")
                    status = data.get("status")
                    reply = data.get("nurseReply")
                    if isinstance(req_id, str) and isinstance(status, str):
                        updated = db.update_status(
                            req_id,
                            status,
                            actor="family" if care_mode == "home" else "nurse",
                            nurse_reply=reply,
                        )
                        if (
                            updated
                            and updated.get("care_mode", "hospital") == care_mode
                            and updated.get("session_id", "default") == session
                        ):
                            payload = {"type": "request_update", "request": serialize_request(updated)}
                            await manager.broadcast_console(session, care_mode, payload)
                            await manager.send_to_patient(session, updated["bed_id"], payload)
        except WebSocketDisconnect:
            manager.disconnect_console(session, care_mode, ws)

    @app.websocket("/ws/console/{care_mode}")
    async def ws_console(ws: WebSocket, care_mode: str, session: str = "default") -> None:
        await handle_console_ws(ws, care_mode, session=session)

    @app.websocket("/ws/nurse")
    async def ws_nurse(ws: WebSocket, session: str = "default") -> None:
        await handle_console_ws(ws, "hospital", session=session)

    # Single-origin Start Page & built frontend serving
    patient_dist = ROOT_DIR / "apps" / "patient" / "dist"
    nurse_dist = ROOT_DIR / "apps" / "nurse" / "dist"

    @app.get("/", response_class=HTMLResponse)
    def start_page() -> str:
        return """<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BlinkBridge — Judge Demo</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #fafafa; color: #18181b; }
    .wrap { max-width: 820px; margin: 40px auto; padding: 24px; }
    .card { background: #fff; border: 1px solid #e4e4e7; border-radius: 18px; padding: 32px; box-shadow: 0 2px 8px rgba(24,24,27,0.04); }
    .logo { height: 68px; width: auto; display: block; margin-bottom: 16px; }
    h1 { margin: 0 0 8px; font-size: 26px; }
    .sub { color: #52525b; margin-bottom: 20px; }
    .steps { background: #f4f4f5; border-radius: 12px; padding: 16px 20px; margin-bottom: 24px; }
    .steps li { margin: 8px 0; font-size: 16px; }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .btn { display: inline-block; padding: 14px 22px; border-radius: 999px; font-weight: 700; text-decoration: none; font-size: 16px; }
    .btn-primary { background: #18181b; color: #fff; }
    .btn-secondary { background: #3f3f46; color: #fff; }
    .btn-home { background: #0d9488; color: #fff; }
    .session { margin-top: 16px; font-size: 13px; color: #52525b; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <img class="logo" src="/patient/logo.png" alt="BlinkBridge" />
      <h1>Assistive Blink Communication</h1>
      <div class="sub">Demo prototype (not a medical device). Each visitor gets an isolated demo session.</div>
      <ol class="steps">
        <li>Open <strong>Nurse console</strong> (Hospital) or <strong>Family console</strong> (Home) in a second tab.</li>
        <li>Click <strong>Try as Patient</strong>, allow camera (or click <em>Use Simulated Input</em>), and run Calibration.</li>
        <li>Blink twice (longer blinks) to wake, select a request, and watch it arrive live on the matching console.</li>
      </ol>
      <div class="actions">
        <a id="btn-patient" class="btn btn-primary" href="/patient/">Try as Patient</a>
        <a id="btn-nurse" class="btn btn-secondary" href="/nurse/" target="_blank">Open Nurse console</a>
        <a id="btn-family" class="btn btn-home" href="/family/?mode=family" target="_blank">Open Family console</a>
      </div>
      <div class="session">Your isolated demo session: <code id="sid"></code></div>
    </div>
  </div>
  <script>
    const key = 'blinkbridge.demo.session';
    let sid = localStorage.getItem(key);
    if (!sid) {
      sid = (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10));
      localStorage.setItem(key, sid);
    }
    document.getElementById('sid').textContent = sid;
    document.getElementById('btn-patient').href = '/patient/?session=' + encodeURIComponent(sid);
    document.getElementById('btn-nurse').href = '/nurse/?session=' + encodeURIComponent(sid);
    document.getElementById('btn-family').href = '/family/?mode=family&session=' + encodeURIComponent(sid);
  </script>
</body>
</html>"""

    if patient_dist.exists():
        app.mount("/patient", StaticFiles(directory=str(patient_dist), html=True), name="patient_app")

    if nurse_dist.exists():
        app.mount("/nurse", StaticFiles(directory=str(nurse_dist), html=True), name="nurse_app")
        app.mount("/family", StaticFiles(directory=str(nurse_dist), html=True), name="family_app")

    return app


app = create_app()

