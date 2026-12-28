import json
import os
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
TIMINGS_PATH = ROOT_DIR / "shared" / "timings.json"
DEFAULT_DB_PATH = ROOT_DIR / "server" / "blinkbridge.db"


def load_timings() -> dict[str, Any]:
    with TIMINGS_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


TIMINGS = load_timings()
STAFF_PIN = os.environ.get("BLINKBRIDGE_STAFF_PIN", "2468")
DEMO_MODE = os.environ.get("BLINKBRIDGE_DEMO_MODE", "true").lower() == "true"
DB_PATH = Path(os.environ.get("BLINKBRIDGE_DB_PATH", str(DEFAULT_DB_PATH)))
ELEVENLABS_API_KEY = os.environ.get("ELEVENLABS_API_KEY", "").strip()
ELEVENLABS_VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID", "21m00Tcm4TlvDq8ikWAM").strip()

