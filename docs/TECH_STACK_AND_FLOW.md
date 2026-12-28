# BlinkBridge — Tech Stack & System Flow

BlinkBridge is an offline-capable assistive communication prototype that lets a patient communicate requests and control room appliances using intentional eye blinks, with real-time delivery tracking between the Patient screen and the Nurse (Hospital) or Family (Home) console.

---

## 1. Repository Structure (Monorepo)

| Path | Role |
|---|---|
| `apps/patient` | Patient-facing web app: local camera vision worker, blink calibration, XState interaction machine, bedside UI, animated guide, and simulated ESP32 Room IoT panel |
| `apps/nurse` | Caregiver console serving both **Nurse Console** (`/nurse/`) for Hospital mode and **Family Console** (`/family/?mode=family`) for Home mode |
| `server` | Python FastAPI backend providing REST APIs, mode-isolated WebSockets, SQLite persistence, escalation background loop, and single-origin static hosting |
| `shared` | Shared TypeScript types (`@blinkbridge/shared`) and centralized timing configuration (`shared/timings.json`) |
| `Dockerfile` | Multi-stage Docker build (Node 22 + `pnpm` builds both frontends; Python 3.13 serves everything on one origin) |

---

## 2. Complete Tech Stack

### Frontend (`apps/patient` & `apps/nurse`)
- **Framework & Language**: React 19 (`^19.0.0`), TypeScript (`^5.7.3`), built with Vite (`^6.1.0`) in a `pnpm` workspace.
- **State Machine**: XState v5 (`xstate` `^5.33.5`, `@xstate/react` `^6.1.0`) for deterministic, testable patient interaction states (`SETUP`, `CALIBRATE`, `TUTORIAL` animated guide, `RESTING`, `SCANNING`, `CONFIRM`, `HELP_COUNTDOWN`, `TRACKING`).
- **Computer Vision (100% In-Browser / Local)**:
  - MediaPipe Tasks Vision (`@mediapipe/tasks-vision` `^0.10.18`) Face Landmarker with blendshapes (`eyeBlinkLeft`, `eyeBlinkRight`).
  - Runs inside a dedicated **Web Worker** using locally served WASM and model assets (video frames never leave the browser).
- **Audio & Accessibility**:
  - **Web Audio API** for threshold cue beeps (`700 ms` intentional blink cue, `3000 ms` rest cue).
  - **Web Speech API** (`window.speechSynthesis`) for spoken menu items, screen guidance, and bilingual (`en` / `hi`) animated guide narration.
  - **Atkinson Hyperlegible** (`@fontsource/atkinson-hyperlegible` `^5.1.0`) bundled locally for high-legibility clinical typography, plus `lucide-react` (`^0.475.0`) icons.
- **Testing**: Vitest (`^3.0.5`) for blink segmentation, XState transitions, delivery tracking, camera preview state, guidance, and simulated IoT gateway tests.

### Backend (`server`)
- **API & WebSockets**: FastAPI (`>=0.115.0`), Uvicorn (`>=0.34.0`), Pydantic (`>=2.10.0`), WebSockets (`>=14.0`).
- **Database**: SQLite (`server/app/db.py`) with 5 tables:
  - `beds` — bed/room metadata
  - `requests` — patient/home requests (`request_id`, `bed_id`, `session_id`, `care_mode`, `category`, `detail`, `severity`, `priority`, `status`, `nurse_reply`, `escalated`)
  - `status_events` — immutable status audit log
  - `calibrations` — stored open/closed calibration thresholds
  - `device_health` — camera, face-detection, and heartbeat status per bed/room
- **Testing**: Pytest (`>=8.3.0`) + `httpx` (`>=0.28.0`) FastAPI `TestClient`.

### IoT Room Control (`apps/patient/src/iot`)
- **Simulated ESP32-S3 Edge Gateway** (`simulatedGateway.ts`): Uses a unified `RoomCommand` / `RoomTelemetry` interface (`fan_speed` 0–3, `light_on`/`light_off`, `buzz`/`buzz_off`, `set_auto`) so a physical ESP32 WebSocket gateway can drop in without changing UI or state machine code.

---

## 3. End-to-End Architecture Flowchart

```mermaid
flowchart LR
  subgraph Browser["Patient Browser (100% Local Video)"]
    CAM["Webcam / Simulated Input"] --> WW["Web Worker\nMediaPipe Face Landmarker\n(Local WASM + Model)"]
    WW -->|"eyeBlinkLeft, eyeBlinkRight\n(>= 20 fps)"| FILT["3-Frame Median Filter\n+ Hysteresis Segmenter"]
    FILT -->|"NATURAL / LONG / REST_LONG\nDOUBLE_LONG / TRIPLE_QUICK / VERY_LONG"| FSM["XState Machine\n(patientMachine.ts)"]
    FSM --> UI["Patient UI + Speech/Beep\n(Setup, Guide, Scanning, Tracking)"]
    FSM -->|"Home Mode IoT"| IOT["Simulated ESP32 Gateway\n(Fan PWM, Lamp, Buzzer, Auto Rules)"]
  end

  subgraph Server["FastAPI Backend (Single Origin :8000 / Render)"]
    API["REST + Static Host\n/, /patient/, /nurse/, /family/"]
    WS_P["WS /ws/patient/{bedId}?session=..."]
    WS_C["WS /ws/console/{careMode}?session=..."]
    ESC["Background Escalation Loop\n(P1: 20s, Normal: 60s)"]
    DB[("SQLite\nrequests, status_events,\nbeds, calibrations, device_health")]
  end

  subgraph Consoles["Caregiver Consoles (Session & Mode Isolated)"]
    NURSE["Nurse Console (/nurse/)\nHospital Requests + Ward Care"]
    FAMILY["Family Console (/family/?mode=family)\nHome Requests + Room Alerts"]
  end

  UI <-->|"WS: requests, heartbeats, status"| WS_P
  WS_P <--> DB
  API <--> DB
  ESC -->|"escalation_alert"| WS_C
  WS_C <--> DB
  WS_C <-->|"careMode = hospital"| NURSE
  WS_C <-->|"careMode = home"| FAMILY
```

---

## 4. Blink Engine & Interaction State Machine Flow

### A. Blink Classification (`shared/timings.json`)
| Signal / Duration | Classification | System Action |
|---|---|---|
| `< 700 ms` | `NATURAL` | Ignored everywhere (never selects, resets, or cancels) |
| `700 – 3000 ms` | `LONG` | Soft beep at `700 ms`; selects highlighted item / confirms |
| `2x LONG` (gap `< 2000 ms`) | `DOUBLE_LONG` | Wakes screen from `RESTING` to `SCANNING` (or returns from `TRACKING`) |
| `3x` quick blinks (gap `< 1100 ms`) | `TRIPLE_QUICK` | Returns to `RESTING` from any screen (except `HELP_COUNTDOWN`) |
| `3000 – 5000 ms` | `REST_LONG` | Double beep at `3000 ms`; returns to `RESTING` (except `HELP_COUNTDOWN`) |
| `> 5000 ms` | `VERY_LONG` | Ignored for safety; never triggers an action |

### B. State Machine Flow

```mermaid
flowchart TD
  SETUP["SETUP\n(Camera, Calibration, Hospital/Home Mode)"] -->|"Open Patient Screen"| RESTING
  SETUP <-->|"How It Works / OPEN_GUIDE"| GUIDE["TUTORIAL\n(Animated Guide EN/HI)"]
  GUIDE -->|"Start Using"| RESTING

  RESTING["RESTING\n(Dim screen, 'Blink 2 times to start')"] -->|"DOUBLE_LONG"| SCANNING

  SCANNING["SCANNING\n(2.5s dwell per tile, pauses on eye close)"] -->|"2 idle rounds / Rest tile / 3x quick blink"| RESTING
  SCANNING -->|"LONG on Help"| HELP["HELP_COUNTDOWN (5s)\nLONG cancels -> RESTING\nTimeout -> Priority 1 Send"]
  SCANNING -->|"LONG on Submenu (Needs, Pain, Ward Care / Home)"| SCANNING
  SCANNING -->|"LONG on IoT Action (Home Mode)"| IOT_EXEC["Execute Fan Speed / Lamp / Auto Rule\n(Stay in SCANNING)"]
  SCANNING -->|"LONG on Request"| CONFIRM

  CONFIRM["CONFIRM ('Send X?')\n6s timeout cancels -> SCANNING"] -->|"LONG = YES"| TRACKING
  HELP -->|"5s elapsed"| TRACKING

  TRACKING["TRACKING\n(SENT -> RECEIVED -> COMING -> DONE\nor NOT_DELIVERED after 5s)"] -->|"DOUBLE_LONG"| SCANNING
  TRACKING -->|"TRIPLE_QUICK / REST_LONG"| RESTING
```

---

## 5. Request Delivery, Mode Isolation & Escalation Flow

```mermaid
sequenceDiagram
  participant P as Patient App
  participant S as FastAPI Server + SQLite
  participant C as Nurse / Family Console

  P->>S: WS request {requestId, careMode, sessionId, priority}
  S->>S: Save to SQLite (idempotent by requestId, status=SENT)
  S-->>P: request_update (status=SENT)
  S->>C: Broadcast ONLY to matching (sessionId, careMode) console

  alt Console is open
    C-->>S: WS ack_received {requestId}
    S->>S: Update status=RECEIVED
    S-->>P: request_update (status=RECEIVED)
    Note over C,P: Caregiver taps Coming / Done -> status_update -> Patient updates live
  else No ack within 5s (ackTimeoutMs)
    P->>P: Show & speak NOT_DELIVERED; retry with same requestId
  end

  alt Unanswered after 20s (P1) or 60s (P2/P3)
    S->>C: escalation_alert {request}
  end
```

---

## 6. Hospital vs. Home Mode Separation

| Feature | Hospital Mode | Home Mode |
|---|---|---|
| Console Route | `/nurse/` (**Nurse Console**) | `/family/?mode=family` (**Family Console**) |
| WebSocket Channel | `/ws/console/hospital?session=...` | `/ws/console/home?session=...` |
| Root Menu Special Tile | **Ward Care** (`Adjust bed`, `Blanket`, `Dim lights`, `Call doctor`) | **Home** (`Call family`, `Fan speed`, `Light on/off`, `Auto rules`, `Silence buzzer`) |
| Smart-Home IoT Panel | Hidden / disabled | Enabled (`RoomPanel` with Fan PWM, Lamp, Buzzer, Temp/Lux sliders) |
| Wording & Voice | "Nurse is coming", Bed IDs (`BED-1`) | "Family is coming", Room IDs (`ROOM-1`) |

