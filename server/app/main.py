import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
import time
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
import httpx
from pydantic import BaseModel, ValidationError

from .config import DB_PATH, DEMO_MODE, ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID, ROOT_DIR, STAFF_PIN, TIMINGS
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
            "elevenLabsConfigured": bool(ELEVENLABS_API_KEY),
            "neuralTts": True,
        }

    class TtsBody(BaseModel):
        text: str
        lang: str = "en"

    tts_cache: dict[tuple[str, str], bytes] = {}
    neural_voices: dict[str, str] = {
        "en": "en-IN-NeerjaNeural",
        "hi": "hi-IN-SwaraNeural",
        "mr": "mr-IN-AarohiNeural",
    }

    @app.post("/api/tts")
    async def synthesize_tts(body: TtsBody) -> Response:
        clean_text = body.text.strip()[:500]
        if not clean_text:
            return Response(status_code=204)

        cache_key = (body.lang, clean_text)
        cached = tts_cache.get(cache_key)
        if cached:
            return Response(content=cached, media_type="audio/mpeg")

        if ELEVENLABS_API_KEY:
            url = f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}"
            headers = {
                "xi-api-key": ELEVENLABS_API_KEY,
                "Content-Type": "application/json",
                "Accept": "audio/mpeg",
            }
            payload = {
                "text": clean_text,
                "model_id": "eleven_multilingual_v2",
                "voice_settings": {"stability": 0.55, "similarity_boost": 0.78},
            }
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.post(url, headers=headers, json=payload)
                if resp.status_code == 200 and resp.content:
                    tts_cache[cache_key] = resp.content
                    return Response(content=resp.content, media_type="audio/mpeg")
            except Exception:
                pass

        # Built-in Neural TTS (Microsoft Edge Neural voices for English, Hindi, Marathi)
        try:
            import edge_tts

            voice = neural_voices.get(body.lang, neural_voices["en"])
            communicate = edge_tts.Communicate(clean_text, voice)
            chunks: list[bytes] = []
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio" and chunk.get("data"):
                    chunks.append(chunk["data"])
            audio_bytes = b"".join(chunks)
            if audio_bytes:
                if len(tts_cache) > 256:
                    tts_cache.clear()
                tts_cache[cache_key] = audio_bytes
                return Response(content=audio_bytes, media_type="audio/mpeg")
        except Exception:
            pass

        return Response(status_code=204)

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

                elif msg_type == "watch_alert":
                    care_mode = data.get("careMode", "hospital")
                    if care_mode in ("hospital", "home"):
                        await manager.broadcast_console(
                            session,
                            care_mode,
                            {
                                "type": "watch_alert",
                                "bedId": data.get("bedId", bed_id),
                                "careMode": care_mode,
                                "event": data.get("event", "activity_detected"),
                                "message": data.get("message", "Activity detected, please check the patient"),
                                "timestamp": data.get("timestamp", int(time.time() * 1000)),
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

    # Single-origin Setup/Patient entry & built frontend serving
    patient_dist = ROOT_DIR / "apps" / "patient" / "dist"
    nurse_dist = ROOT_DIR / "apps" / "nurse" / "dist"

    @app.get("/")
    def root_redirect(request: Request) -> RedirectResponse:
        qs = request.url.query
        target = f"/patient/?{qs}" if qs else "/patient/"
        return RedirectResponse(url=target, status_code=307)

    if patient_dist.exists():
        app.mount("/patient", StaticFiles(directory=str(patient_dist), html=True), name="patient_app")

    if nurse_dist.exists():
        app.mount("/nurse", StaticFiles(directory=str(nurse_dist), html=True), name="nurse_app")
        app.mount("/family", StaticFiles(directory=str(nurse_dist), html=True), name="family_app")

    return app


app = create_app()

