import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from .models import CalibrationBody, HeartbeatMessage, RequestMessage, RequestStatus

STATUS_RANK: dict[str, int] = {
    "NOT_DELIVERED": 0,
    "QUEUED": 1,
    "SENT": 2,
    "RECEIVED": 3,
    "COMING": 4,
    "DONE": 5,
}


def can_transition(current: Optional[str], target: str) -> bool:
    if current is None:
        return True
    if current == target:
        return True
    return STATUS_RANK.get(target, -1) > STATUS_RANK.get(current, -1)


class Database:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS beds (
                    bed_id TEXT PRIMARY KEY,
                    label TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS requests (
                    request_id TEXT PRIMARY KEY,
                    bed_id TEXT NOT NULL,
                    session_id TEXT NOT NULL DEFAULT 'default',
                    care_mode TEXT NOT NULL DEFAULT 'hospital',
                    interaction_mode TEXT NOT NULL DEFAULT 'independent',
                    category TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    severity TEXT,
                    priority INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    nurse_reply TEXT,
                    escalated INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS status_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    request_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    note TEXT,
                    ts INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS calibrations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    bed_id TEXT NOT NULL,
                    open_level REAL NOT NULL,
                    closed_level REAL NOT NULL,
                    close_threshold REAL NOT NULL,
                    reopen_threshold REAL NOT NULL,
                    separation REAL NOT NULL,
                    calibrated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS device_health (
                    bed_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL DEFAULT 'default',
                    care_mode TEXT NOT NULL DEFAULT 'hospital',
                    camera_ok INTEGER NOT NULL,
                    face_detected INTEGER NOT NULL,
                    last_heartbeat INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                """
            )
            # Safe migration for existing SQLite files created before care_mode / session_id / interaction_mode
            req_cols = {r["name"] for r in conn.execute("PRAGMA table_info(requests)").fetchall()}
            if "care_mode" not in req_cols:
                conn.execute("ALTER TABLE requests ADD COLUMN care_mode TEXT NOT NULL DEFAULT 'hospital'")
            if "session_id" not in req_cols:
                conn.execute("ALTER TABLE requests ADD COLUMN session_id TEXT NOT NULL DEFAULT 'default'")
            if "interaction_mode" not in req_cols:
                conn.execute("ALTER TABLE requests ADD COLUMN interaction_mode TEXT NOT NULL DEFAULT 'independent'")
            health_cols = {r["name"] for r in conn.execute("PRAGMA table_info(device_health)").fetchall()}
            if "care_mode" not in health_cols:
                conn.execute("ALTER TABLE device_health ADD COLUMN care_mode TEXT NOT NULL DEFAULT 'hospital'")
            if "session_id" not in health_cols:
                conn.execute("ALTER TABLE device_health ADD COLUMN session_id TEXT NOT NULL DEFAULT 'default'")

    def upsert_request(self, msg: RequestMessage) -> tuple[dict[str, Any], bool]:
        now = int(time.time() * 1000)
        incoming_status: RequestStatus = "SENT" if msg.status in ("QUEUED", "NOT_DELIVERED") else msg.status
        with self._connect() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO beds (bed_id, label, updated_at) VALUES (?, ?, ?)",
                (msg.bedId, msg.bedId.upper(), now),
            )
            existing = conn.execute(
                "SELECT * FROM requests WHERE request_id = ?", (msg.requestId,)
            ).fetchone()

            if existing is None:
                conn.execute(
                    """
                    INSERT INTO requests (
                        request_id, bed_id, session_id, care_mode, interaction_mode, category, detail, severity,
                        priority, created_at, updated_at, status, nurse_reply, escalated
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)
                    """,
                    (
                        msg.requestId,
                        msg.bedId,
                        msg.sessionId,
                        msg.careMode,
                        msg.interactionMode,
                        msg.category,
                        msg.detail,
                        msg.severity,
                        msg.priority,
                        msg.createdAt,
                        now,
                        incoming_status,
                    ),
                )
                conn.execute(
                    "INSERT INTO status_events (request_id, status, actor, note, ts) VALUES (?, ?, ?, ?, ?)",
                    (msg.requestId, incoming_status, "patient", None, now),
                )
                row = conn.execute(
                    "SELECT * FROM requests WHERE request_id = ?", (msg.requestId,)
                ).fetchone()
                return dict(row), True

            # Idempotent: keep existing state without moving backwards
            return dict(existing), False

    def update_status(
        self,
        request_id: str,
        target_status: RequestStatus,
        actor: str = "nurse",
        nurse_reply: Optional[str] = None,
    ) -> Optional[dict[str, Any]]:
        now = int(time.time() * 1000)
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT * FROM requests WHERE request_id = ?", (request_id,)
            ).fetchone()
            if existing is None:
                return None

            current_status = existing["status"]
            if not can_transition(current_status, target_status):
                return dict(existing)

            if current_status != target_status or (nurse_reply and nurse_reply != existing["nurse_reply"]):
                conn.execute(
                    """
                    UPDATE requests
                    SET status = ?, nurse_reply = COALESCE(?, nurse_reply), updated_at = ?
                    WHERE request_id = ?
                    """,
                    (target_status, nurse_reply, now, request_id),
                )
                conn.execute(
                    "INSERT INTO status_events (request_id, status, actor, note, ts) VALUES (?, ?, ?, ?, ?)",
                    (request_id, target_status, actor, nurse_reply, now),
                )

            row = conn.execute(
                "SELECT * FROM requests WHERE request_id = ?", (request_id,)
            ).fetchone()
            return dict(row)

    def mark_escalated(self, request_id: str) -> Optional[dict[str, Any]]:
        now = int(time.time() * 1000)
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT * FROM requests WHERE request_id = ?", (request_id,)
            ).fetchone()
            if existing is None or existing["escalated"] == 1:
                return dict(existing) if existing else None
            conn.execute(
                "UPDATE requests SET escalated = 1, updated_at = ? WHERE request_id = ?",
                (now, request_id),
            )
            conn.execute(
                "INSERT INTO status_events (request_id, status, actor, note, ts) VALUES (?, ?, ?, ?, ?)",
                (request_id, existing["status"], "system", "ESCALATED_SECOND_RESPONDER", now),
            )
            row = conn.execute(
                "SELECT * FROM requests WHERE request_id = ?", (request_id,)
            ).fetchone()
            return dict(row)

    def list_requests(
        self,
        include_done: bool = True,
        bed_id: Optional[str] = None,
        care_mode: Optional[str] = None,
        session_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        query = "SELECT * FROM requests"
        clauses: list[str] = []
        params: list[Any] = []
        if not include_done:
            clauses.append("status != 'DONE'")
        if bed_id:
            clauses.append("bed_id = ?")
            params.append(bed_id)
        if care_mode:
            clauses.append("care_mode = ?")
            params.append(care_mode)
        if session_id:
            clauses.append("session_id = ?")
            params.append(session_id)
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " ORDER BY CASE WHEN status = 'DONE' THEN 1 ELSE 0 END, priority ASC, created_at ASC"
        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
            return [dict(r) for r in rows]

    def record_heartbeat(self, hb: HeartbeatMessage) -> dict[str, Any]:
        now = int(time.time() * 1000)
        with self._connect() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO beds (bed_id, label, updated_at) VALUES (?, ?, ?)",
                (hb.bedId, hb.bedId.upper(), now),
            )
            conn.execute(
                """
                INSERT INTO device_health (bed_id, session_id, care_mode, camera_ok, face_detected, last_heartbeat, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(bed_id) DO UPDATE SET
                    session_id = excluded.session_id,
                    care_mode = excluded.care_mode,
                    camera_ok = excluded.camera_ok,
                    face_detected = excluded.face_detected,
                    last_heartbeat = excluded.last_heartbeat,
                    updated_at = excluded.updated_at
                """,
                (hb.bedId, hb.sessionId, hb.careMode, int(hb.cameraOk), int(hb.faceDetected), hb.timestamp, now),
            )
            row = conn.execute(
                "SELECT * FROM device_health WHERE bed_id = ?", (hb.bedId,)
            ).fetchone()
            return dict(row)

    def list_device_health(
        self,
        care_mode: Optional[str] = None,
        session_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        query = "SELECT * FROM device_health"
        clauses: list[str] = []
        params: list[Any] = []
        if care_mode:
            clauses.append("care_mode = ?")
            params.append(care_mode)
        if session_id:
            clauses.append("session_id = ?")
            params.append(session_id)
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " ORDER BY bed_id ASC"
        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()
            return [dict(r) for r in rows]

    def save_calibration(self, body: CalibrationBody) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO calibrations (
                    bed_id, open_level, closed_level, close_threshold,
                    reopen_threshold, separation, calibrated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    body.bedId,
                    body.openLevel,
                    body.closedLevel,
                    body.closeThreshold,
                    body.reopenThreshold,
                    body.separation,
                    body.calibratedAt,
                ),
            )

    def get_metrics(self) -> dict[str, Any]:
        with self._connect() as conn:
            total = conn.execute("SELECT COUNT(*) FROM requests").fetchone()[0]
            open_count = conn.execute("SELECT COUNT(*) FROM requests WHERE status != 'DONE'").fetchone()[0]
            escalated = conn.execute("SELECT COUNT(*) FROM requests WHERE escalated = 1").fetchone()[0]
            events = conn.execute("SELECT COUNT(*) FROM status_events").fetchone()[0]
            beds = conn.execute("SELECT COUNT(*) FROM device_health").fetchone()[0]
            return {
                "totalRequests": total,
                "openRequests": open_count,
                "escalatedRequests": escalated,
                "statusEvents": events,
                "trackedBeds": beds,
            }

