from pathlib import Path
import time

from fastapi.testclient import TestClient

from app.config import TIMINGS
from app.main import create_app
from app.models import RequestMessage


def make_client(tmp_path: Path) -> TestClient:
    app = create_app(db_path=tmp_path / "test.db")
    return TestClient(app)


def test_health_and_pin_auth(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["ok"] is True

    bad = client.post("/api/auth/pin", json={"pin": "0000"})
    assert bad.status_code == 401

    good = client.post("/api/auth/pin", json={"pin": "2468"})
    assert good.status_code == 200
    assert good.json()["ok"] is True


def test_idempotency_and_no_backward_status(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    req_payload = {
        "v": 1,
        "type": "request",
        "requestId": "req-uuid-1",
        "bedId": "bed-1",
        "category": "pain",
        "detail": "chest",
        "severity": "very_bad",
        "priority": 1,
        "createdAt": int(time.time() * 1000),
        "status": "QUEUED",
    }

    with client.websocket_connect("/ws/patient/bed-1") as pws:
        restore = pws.receive_json()
        assert restore["type"] == "restore"

        # Send same requestId twice
        pws.send_json(req_payload)
        ack1 = pws.receive_json()
        assert ack1["request"]["status"] == "SENT"

        pws.send_json(req_payload)
        ack2 = pws.receive_json()
        assert ack2["request"]["requestId"] == "req-uuid-1"

    # Only one request should exist in DB
    reqs = client.get("/api/requests").json()["requests"]
    assert len(reqs) == 1

    # Advance status forward: SENT -> COMING -> DONE
    r1 = client.post("/api/requests/req-uuid-1/status", json={"status": "COMING"})
    assert r1.status_code == 200
    assert r1.json()["request"]["status"] == "COMING"

    r2 = client.post("/api/requests/req-uuid-1/status", json={"status": "DONE"})
    assert r2.status_code == 200
    assert r2.json()["request"]["status"] == "DONE"

    # Attempt backward transition DONE -> RECEIVED: must remain DONE
    r3 = client.post("/api/requests/req-uuid-1/status", json={"status": "RECEIVED"})
    assert r3.status_code == 200
    assert r3.json()["request"]["status"] == "DONE"


def test_patient_nurse_websocket_roundtrip(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    with client.websocket_connect("/ws/nurse") as nws, client.websocket_connect("/ws/patient/bed-2") as pws:
        snap = nws.receive_json()
        assert snap["type"] == "snapshot"
        assert pws.receive_json()["type"] == "restore"

        pws.send_json({
            "v": 1,
            "type": "request",
            "requestId": "req-uuid-2",
            "bedId": "bed-2",
            "category": "help",
            "detail": "urgent_help",
            "priority": 1,
            "createdAt": int(time.time() * 1000),
            "status": "QUEUED",
        })

        p_ack = pws.receive_json()
        assert p_ack["request"]["status"] == "SENT"

        n_msg = nws.receive_json()
        assert n_msg["type"] == "request_update"
        assert n_msg["request"]["requestId"] == "req-uuid-2"

        # Nurse console acknowledges receipt
        nws.send_json({"type": "ack_received", "requestId": "req-uuid-2"})
        n_rec = nws.receive_json()
        p_rec = pws.receive_json()
        assert n_rec["request"]["status"] == "RECEIVED"
        assert p_rec["request"]["status"] == "RECEIVED"

        # Nurse marks COMING with reply
        nws.send_json({
            "type": "status_update",
            "requestId": "req-uuid-2",
            "status": "COMING",
            "nurseReply": "On my way",
        })
        n_com = nws.receive_json()
        p_com = pws.receive_json()
        assert n_com["request"]["status"] == "COMING"
        assert p_com["request"]["nurseReply"] == "On my way"


def test_escalation_uses_timings_json(tmp_path: Path) -> None:
    p1_ms = int(TIMINGS["network"]["escalationPriority1Ms"])
    normal_ms = int(TIMINGS["network"]["escalationNormalMs"])

    # Use a short copy of timings only to verify the background loop fires,
    # while checking exact threshold values from timings.json
    assert p1_ms == 20000
    assert normal_ms == 60000

    app = create_app(db_path=tmp_path / "esc.db", timings=TIMINGS)
    db = app.state.db
    manager = app.state.manager

    base_ts = 1_000_000
    db.upsert_request(
        RequestMessage(
            requestId="esc-p1",
            bedId="bed-1",
            category="help",
            detail="urgent_help",
            priority=1,
            createdAt=base_ts,
            status="SENT",
        )
    )
    db.upsert_request(
        RequestMessage(
            requestId="esc-p3",
            bedId="bed-2",
            category="needs",
            detail="water",
            priority=3,
            createdAt=base_ts,
            status="SENT",
        )
    )
    # A request already marked COMING should never escalate
    db.upsert_request(
        RequestMessage(
            requestId="esc-coming",
            bedId="bed-3",
            category="help",
            detail="urgent_help",
            priority=1,
            createdAt=base_ts,
            status="SENT",
        )
    )
    db.update_status("esc-coming", "COMING")

    import asyncio
    from app.main import check_escalations

    # At base_ts + p1_ms: only esc-p1 escalates; esc-p3 and esc-coming do not
    escalated_1 = asyncio.run(check_escalations(db, manager, timings=TIMINGS, now_ms=base_ts + p1_ms))
    assert [r["requestId"] for r in escalated_1] == ["esc-p1"]

    # At base_ts + normal_ms: esc-p3 escalates; esc-coming still does not
    escalated_2 = asyncio.run(check_escalations(db, manager, timings=TIMINGS, now_ms=base_ts + normal_ms))
    assert [r["requestId"] for r in escalated_2] == ["esc-p3"]


def test_hospital_and_home_routing_isolation(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    with (
        client.websocket_connect("/ws/console/hospital") as hosp_ws,
        client.websocket_connect("/ws/console/home") as home_ws,
        client.websocket_connect("/ws/patient/bed-1") as p_hosp,
        client.websocket_connect("/ws/patient/room-1") as p_home,
    ):
        assert hosp_ws.receive_json()["type"] == "snapshot"
        assert home_ws.receive_json()["type"] == "snapshot"
        assert p_hosp.receive_json()["type"] == "restore"
        assert p_home.receive_json()["type"] == "restore"

        # Send hospital request -> only hosp_ws should receive it
        p_hosp.send_json({
            "v": 1,
            "type": "request",
            "requestId": "req-hosp-only",
            "bedId": "bed-1",
            "careMode": "hospital",
            "category": "needs",
            "detail": "water",
            "priority": 3,
            "createdAt": int(time.time() * 1000),
            "status": "QUEUED",
        })
        assert p_hosp.receive_json()["request"]["requestId"] == "req-hosp-only"
        hosp_msg = hosp_ws.receive_json()
        assert hosp_msg["request"]["requestId"] == "req-hosp-only"
        assert hosp_msg["request"]["careMode"] == "hospital"

        # Send home request -> only home_ws should receive it
        p_home.send_json({
            "v": 1,
            "type": "request",
            "requestId": "req-home-only",
            "bedId": "room-1",
            "careMode": "home",
            "category": "home",
            "detail": "call_family",
            "priority": 3,
            "createdAt": int(time.time() * 1000),
            "status": "QUEUED",
        })
        assert p_home.receive_json()["request"]["requestId"] == "req-home-only"
        home_msg = home_ws.receive_json()
        assert home_msg["request"]["requestId"] == "req-home-only"
        assert home_msg["request"]["careMode"] == "home"

    hosp_list = client.get("/api/requests?care_mode=hospital").json()["requests"]
    home_list = client.get("/api/requests?care_mode=home").json()["requests"]
    assert [r["requestId"] for r in hosp_list] == ["req-hosp-only"]
    assert [r["requestId"] for r in home_list] == ["req-home-only"]


def test_demo_session_isolation_and_start_page(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    home_redirect = client.get("/", follow_redirects=False)
    assert home_redirect.status_code == 307
    assert home_redirect.headers["location"] == "/patient/"

    demo_cfg = client.get("/api/demo-config")
    assert demo_cfg.status_code == 200
    assert demo_cfg.json()["demoMode"] is True
    assert demo_cfg.json()["demoPin"] == "2468"

    with (
        client.websocket_connect("/ws/console/hospital?session=judge-a") as ws_a,
        client.websocket_connect("/ws/console/hospital?session=judge-b") as ws_b,
        client.websocket_connect("/ws/patient/bed-1?session=judge-a") as p_a,
    ):
        assert ws_a.receive_json()["type"] == "snapshot"
        assert ws_b.receive_json()["type"] == "snapshot"
        assert p_a.receive_json()["type"] == "restore"

        p_a.send_json({
            "v": 1,
            "type": "request",
            "requestId": "req-judge-a",
            "bedId": "bed-1",
            "careMode": "hospital",
            "category": "help",
            "detail": "urgent_help",
            "priority": 1,
            "createdAt": int(time.time() * 1000),
            "status": "QUEUED",
        })
        assert p_a.receive_json()["request"]["requestId"] == "req-judge-a"
        assert ws_a.receive_json()["request"]["requestId"] == "req-judge-a"

    # Judge B's session API query must not see Judge A's request
    b_reqs = client.get("/api/requests?session_id=judge-b").json()["requests"]
    a_reqs = client.get("/api/requests?session_id=judge-a").json()["requests"]
    assert b_reqs == []
    assert [r["requestId"] for r in a_reqs] == ["req-judge-a"]


def test_assisted_mode_persistence_and_migration(tmp_path: Path) -> None:
    import sqlite3

    db_file = tmp_path / "legacy.db"
    # Create legacy requests table without interaction_mode to test safe migration
    with sqlite3.connect(db_file) as conn:
        conn.execute(
            """
            CREATE TABLE requests (
                request_id TEXT PRIMARY KEY,
                bed_id TEXT NOT NULL,
                category TEXT NOT NULL,
                detail TEXT NOT NULL,
                severity TEXT,
                priority INTEGER NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                status TEXT NOT NULL,
                nurse_reply TEXT,
                escalated INTEGER NOT NULL DEFAULT 0
            )
            """
        )

    app = create_app(db_path=db_file, timings=TIMINGS)
    client = TestClient(app)

    with (
        client.websocket_connect("/ws/console/home?session=s-assisted") as ws_home,
        client.websocket_connect("/ws/patient/bed-1?session=s-assisted") as ws_patient,
    ):
        assert ws_home.receive_json()["type"] == "snapshot"
        assert ws_patient.receive_json()["type"] == "restore"

        ws_patient.send_json({
            "v": 1,
            "type": "request",
            "requestId": "req-assisted-1",
            "bedId": "bed-1",
            "careMode": "home",
            "interactionMode": "assisted",
            "category": "breathing",
            "detail": "difficulty_breathing",
            "priority": 1,
            "createdAt": int(time.time() * 1000),
            "status": "QUEUED",
        })
        p_ack = ws_patient.receive_json()
        h_msg = ws_home.receive_json()
        assert p_ack["request"]["interactionMode"] == "assisted"
        assert h_msg["request"]["interactionMode"] == "assisted"

    reqs = client.get("/api/requests?care_mode=home&session_id=s-assisted").json()["requests"]
    assert len(reqs) == 1
    assert reqs[0]["interactionMode"] == "assisted"





