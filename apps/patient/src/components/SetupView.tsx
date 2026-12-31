import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ExternalLink,
  Eye,
  EyeOff,
  Play,
  Sliders,
  Sun
} from 'lucide-react';
import { timings, type CareMode, type RoomCommand, type RoomTelemetry } from '@blinkbridge/shared';
import { getDemoSessionId } from '../network/usePatientSocket';
import type { BlinkEngineState } from '../vision/useBlinkEngine';
import { RoomPanel } from './RoomPanel';

interface SetupViewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  engine: BlinkEngineState;
  careMode: CareMode;
  onChangeCareMode: (mode: CareMode) => void;
  roomTelemetry: RoomTelemetry;
  onRoomCommand: (cmd: RoomCommand, value?: boolean | number) => void;
  onRoomSensors: (tempC: number, lightPct: number) => void;
  onRoomDisconnect: (disconnected: boolean) => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onToggleSimulated: (enabled: boolean) => void;
  onSetSimulatedClosed: (closed: boolean) => void;
  onRunCalibration: () => void;
  onEnterTutorial: () => void;
  onEnterPatient: () => void;
  onEnterWatchMode: () => void;
}

export const SetupView: React.FC<SetupViewProps> = ({
  videoRef,
  engine,
  careMode,
  onChangeCareMode,
  roomTelemetry,
  onRoomCommand,
  onRoomSensors,
  onRoomDisconnect,
  onStartCamera,
  onStopCamera,
  onToggleSimulated,
  onSetSimulatedClosed,
  onRunCalibration,
  onEnterTutorial,
  onEnterPatient,
  onEnterWatchMode
}) => {
  const [hideFootage, setHideFootage] = useState(false);
  const signalPct = Math.min(100, Math.max(0, Math.round(engine.smoothedSignal * 100)));
  const closePct = engine.calibration ? Math.round(engine.calibration.closeThreshold * 100) : 48;
  const reopenPct = engine.calibration ? Math.round(engine.calibration.reopenThreshold * 100) : 36;

  return (
    <div className="setup-shell">
      <header className="setup-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '6px 8px', borderRadius: 10 }}
            onClick={() => window.history.back()}
            aria-label="Back"
            title="Back"
          >
            <ChevronLeft size={16} />
          </button>

          <a
            href={`${import.meta.env.BASE_URL}?session=${encodeURIComponent(getDemoSessionId())}`}
            className="brand-row"
            style={{ textDecoration: 'none', color: 'inherit' }}
            title="BlinkBridge Home"
          >
            <img
              src={`${import.meta.env.BASE_URL}logo-mark.png`}
              alt="BlinkBridge"
              style={{ height: 38, width: 'auto', display: 'block' }}
            />
            <div>
              <h1 style={{ margin: 0, fontSize: 22 }}>BlinkBridge — Setup &amp; Blink Calibration</h1>
              <div style={{ fontSize: 14, color: 'var(--setup-muted)' }}>
                Local offline vision worker, blink meter &amp; mode selection
              </div>
            </div>
          </a>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="pill pill-neutral">
            Session: {getDemoSessionId()}
          </span>
          <span className={`pill ${engine.workerReady ? 'pill-ok' : engine.workerError ? 'pill-warn' : 'pill-neutral'}`}>
            {engine.workerReady
              ? `Vision ready (${engine.workerDelegate})`
              : engine.workerError
                ? `Vision error: ${engine.workerError}`
                : 'Loading vision…'}
          </span>
          <span className={`pill ${engine.fps >= timings.vision.targetFps ? 'pill-ok' : 'pill-neutral'}`}>
            <Activity size={14} /> {engine.fps} fps
          </span>
          {engine.simulatedMode && (
            <span className="pill pill-sim">
              <AlertTriangle size={14} /> SIMULATED INPUT
            </span>
          )}
        </div>
      </header>

      {/* Highlighted Judge Mode Switcher & Main Patient Launch */}
      <section className="card" style={{ marginBottom: 18, borderColor: '#d4d4d8' }} aria-label="Mode selection and patient launch">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, flex: 1 }}>
            <button
              type="button"
              onClick={() => onChangeCareMode('hospital')}
              style={{
                flex: '1 1 230px',
                textAlign: 'left',
                padding: '14px 16px',
                borderRadius: 12,
                border: careMode === 'hospital' ? '2px solid #18181b' : '1px solid var(--setup-border)',
                background: careMode === 'hospital' ? '#f4f4f5' : '#ffffff',
                color: 'var(--setup-text)'
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>
                Hospital Mode {careMode === 'hospital' ? '✓ Active' : ''}
              </div>
              <div style={{ fontSize: 13, color: 'var(--setup-muted)' }}>
                Routes to Nurse Console with Ward Care menu (bed, blanket, doctor) &amp; clinical escalation. Smart-home IoT is disabled.
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeCareMode('home')}
              style={{
                flex: '1 1 230px',
                textAlign: 'left',
                padding: '14px 16px',
                borderRadius: 12,
                border: careMode === 'home' ? '2px solid #0d9488' : '1px solid var(--setup-border)',
                background: careMode === 'home' ? '#f0fdfa' : '#ffffff',
                color: 'var(--setup-text)'
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>
                Home Mode {careMode === 'home' ? '✓ Active' : ''}
              </div>
              <div style={{ fontSize: 13, color: 'var(--setup-muted)' }}>
                Routes to Family Console with Call Family &amp; ESP32 room appliance, fan speed, and auto-rule controls.
              </div>
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button
              className="btn btn-primary"
              style={{ padding: '14px 24px', fontSize: 16 }}
              onClick={onEnterPatient}
            >
              <Eye size={18} /> Open Patient Screen
            </button>
            <a
              className="btn"
              style={{
                textDecoration: 'none',
                padding: '14px 22px',
                fontSize: 16,
                background: '#0d9488',
                color: '#ffffff',
                boxShadow: '0 4px 14px rgba(13, 148, 136, 0.28)'
              }}
              href={
                careMode === 'home'
                  ? `/family/?mode=family&session=${encodeURIComponent(getDemoSessionId())}`
                  : `/nurse/?session=${encodeURIComponent(getDemoSessionId())}`
              }
              target="_blank"
              rel="noreferrer"
            >
              {careMode === 'home' ? 'Open Family Console' : 'Open Nurse Console'}
              <ExternalLink size={16} />
            </a>
          </div>
        </div>
      </section>

      {/* Dedicated Watch Mode Card (Staff / Family only) */}
      <section
        className="card"
        style={{
          marginBottom: 18,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          background: '#fafafa'
        }}
        aria-label="Watch Mode"
      >
        <div style={{ flex: '1 1 420px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <strong style={{ fontSize: 16 }}>Watch Mode</strong>
            <span className="pill pill-neutral">Staff / Family Only</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--setup-muted)', lineHeight: 1.45 }}>
            Used when a caregiver steps away. Monitors one tracked face for{' '}
            <strong>eyes staying open (3 s)</strong> or <strong>head movement held (1 s)</strong>, alerts the{' '}
            {careMode === 'home' ? 'Family' : 'Nurse'} console at most once every 2 minutes, and repeats a spoken
            prompt up to 3 times so 2 long blinks open Yes/No and Needs. Automatic home control stays off.
          </div>
        </div>
        <button
          className="btn btn-secondary"
          style={{ padding: '12px 20px', fontSize: 15, borderColor: '#18181b' }}
          onClick={onEnterWatchMode}
        >
          <Eye size={17} /> Start Watch Mode
        </button>
      </section>

      <div className="setup-grid">
        {/* Left: Camera preview & face guide */}
        <section className="card" aria-label="Camera setup">
          <h2 className="card-title">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Camera size={18} /> Camera &amp; Face Guide
            </span>
            {engine.lightingOk !== null && (
              <span className={`pill ${engine.lightingOk ? 'pill-ok' : 'pill-warn'}`}>
                <Sun size={14} />
                {engine.lightingOk ? `Lighting OK (${engine.lightingBrightness})` : `Check lighting (${engine.lightingBrightness})`}
              </span>
            )}
          </h2>

          <div className="video-stage">
            <video
              ref={videoRef}
              playsInline
              muted
              style={
                engine.cameraActive
                  ? hideFootage
                    ? { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }
                    : { display: 'block' }
                  : { display: 'none' }
              }
            />
            {(!engine.cameraActive || hideFootage) && (
              <div style={{ color: '#f5f9fc', textAlign: 'center', padding: 20 }}>
                {hideFootage && engine.cameraActive ? (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Camera footage hidden</div>
                    <div style={{ fontSize: 14, opacity: 0.8 }}>
                      Blink tracking is still active locally.
                    </div>
                  </div>
                ) : engine.simulatedMode ? (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>SIMULATED CAMERA FEED</div>
                    <div style={{ fontSize: 14, opacity: 0.8 }}>
                      Use the &ldquo;Hold to Close Eyes&rdquo; button to test blink durations.
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Camera is off</div>
                    <div style={{ fontSize: 14, opacity: 0.8 }}>Start the camera or enable Simulated Input to test.</div>
                  </div>
                )}
              </div>
            )}
            <div
              className={`face-guide ${
                engine.faceDetected && engine.headPoseOk ? 'ok' : engine.faceLostWarning ? 'warn' : ''
              }`}
            />
          </div>

          {engine.cameraError && (
            <div className="pill pill-warn" style={{ marginTop: 10 }}>
              <AlertTriangle size={14} /> {engine.cameraError}
            </div>
          )}

          {engine.faceLostWarning && (
            <div className="pill pill-warn" style={{ marginTop: 10 }} role="alert">
              <AlertTriangle size={14} /> Face lost or head turned for &gt; 3 s — current closure discarded.
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            {engine.cameraActive && (
              <button className="btn btn-secondary" onClick={() => setHideFootage((h) => !h)}>
                {hideFootage ? <Eye size={16} /> : <EyeOff size={16} />}
                {hideFootage ? 'Show Footage' : 'Hide Footage'}
              </button>
            )}

            <button
              className="btn btn-secondary"
              onClick={() => onToggleSimulated(!engine.simulatedMode)}
            >
              {engine.simulatedMode ? 'Exit Simulated Input' : 'Use Simulated Input'}
            </button>

            {engine.simulatedMode && (
              <button
                className="btn btn-sim-hold"
                onMouseDown={() => onSetSimulatedClosed(true)}
                onMouseUp={() => onSetSimulatedClosed(false)}
                onMouseLeave={() => onSetSimulatedClosed(false)}
                onTouchStart={() => onSetSimulatedClosed(true)}
                onTouchEnd={() => onSetSimulatedClosed(false)}
              >
                <Eye size={16} /> Hold to Close Eyes (SIMULATED)
              </button>
            )}
          </div>
        </section>

        {/* Right: Calibration & Live Blink Meter */}
        <section className="card" aria-label="Calibration and blink meter">
          <h2 className="card-title">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Sliders size={18} /> Calibration &amp; Live Blink Meter
            </span>
            {engine.calibration ? (
              <span className="pill pill-ok">
                <CheckCircle2 size={14} /> Calibrated (Δ {engine.calibration.separation.toFixed(2)})
              </span>
            ) : (
              <span className="pill pill-neutral">Default thresholds</span>
            )}
          </h2>

          <div style={{ marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {!engine.cameraActive ? (
              <button
                className="btn btn-primary"
                style={{ background: 'var(--setup-accent)', padding: '11px 22px', fontSize: 16 }}
                onClick={onStartCamera}
              >
                <Camera size={17} /> Start Camera
              </button>
            ) : (
              <button className="btn btn-secondary" onClick={onStopCamera}>
                Stop Camera
              </button>
            )}

            <button
              className="btn btn-primary"
              onClick={onRunCalibration}
              disabled={
                (!engine.cameraActive && !engine.simulatedMode) ||
                engine.calibrationPhase === 'collecting_open' ||
                engine.calibrationPhase === 'collecting_closed'
              }
            >
              <Play size={16} />
              {engine.calibrationPhase === 'collecting_open'
                ? 'Keep eyes OPEN (2.5 s)…'
                : engine.calibrationPhase === 'collecting_closed'
                  ? 'Keep eyes CLOSED (2.5 s)…'
                  : 'Run Calibration'}
            </button>

            <button className="btn btn-secondary" onClick={onEnterTutorial}>
              How It Works (Animated Guide)
            </button>
          </div>

          {engine.calibrationError && (
            <div className="pill pill-warn" style={{ marginBottom: 12, display: 'flex' }}>
              <AlertTriangle size={14} /> {engine.calibrationError}
            </div>
          )}

          {/* Live signal meter */}
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span>Eye closure signal (smoothed): <strong>{engine.smoothedSignal.toFixed(2)}</strong></span>
              <span>
                {engine.isClosed
                  ? `CLOSED (${Math.round(engine.closureElapsedMs)} ms${
                      engine.closureElapsedMs >= timings.blink.longMinMs ? ' · LONG' : ''
                    })`
                  : 'OPEN'}
              </span>
            </div>
            <div className="meter-track" role="progressbar" aria-valuenow={signalPct} aria-valuemin={0} aria-valuemax={100}>
              <div
                className={`meter-fill ${engine.isClosed ? 'closed' : ''}`}
                style={{ width: `${signalPct}%` }}
              />
              <div
                className="meter-marker"
                style={{ left: `${reopenPct}%`, background: '#3cb179' }}
                title={`Reopen threshold (${(reopenPct / 100).toFixed(2)})`}
              />
              <div
                className="meter-marker"
                style={{ left: `${closePct}%`, background: '#e5484d' }}
                title={`Close threshold (${(closePct / 100).toFixed(2)})`}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--setup-muted)', marginTop: 4 }}>
              <span>Reopen: {(reopenPct / 100).toFixed(2)}</span>
              <span>Close: {(closePct / 100).toFixed(2)}</span>
            </div>
          </div>

          {/* Recent classified blinks */}
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Recent Blinks</div>
            {engine.recentBlinks.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--setup-muted)' }}>
                No blinks recorded yet. Close eyes for 700–3000 ms (until the soft beep) for an intentional blink.
              </div>
            ) : (
              <div className="blink-log">
                {engine.recentBlinks.map((b) => (
                  <div className="blink-row" key={b.id}>
                    <div>
                      <strong>{b.classification}</strong>
                      <span style={{ color: 'var(--setup-muted)', marginLeft: 8 }}>
                        {Math.round(b.features.durationMs)} ms
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--setup-muted)' }}>
                      peak {b.features.peak.toFixed(2)} · ΔLR {b.features.leftRightDiff.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {careMode === 'home' ? (
        <RoomPanel
          telemetry={roomTelemetry}
          onCommand={onRoomCommand}
          onChangeSensors={onRoomSensors}
          onToggleDisconnect={onRoomDisconnect}
        />
      ) : (
        <section className="card" style={{ marginTop: 20 }} aria-label="Hospital Ward Routing">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>Hospital Ward Routing · Bed 1</h2>
              <div style={{ fontSize: 13, color: 'var(--setup-muted)', marginTop: 4 }}>
                Patient menu uses <strong>Ward Care</strong> (Adjust Bed, Blanket, Dim Lights, Call Doctor). Priority 1 alerts escalate in 20 s; normal requests in 60 s.
              </div>
            </div>
            <span className="pill pill-neutral">Home IoT disabled in Hospital Mode</span>
          </div>
        </section>
      )}
    </div>
  );
};

