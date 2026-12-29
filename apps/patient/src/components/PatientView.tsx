import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ExternalLink,
  Eye,
  EyeOff,
  Settings,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff
} from 'lucide-react';
import { timings, type RoomCommand, type RoomTelemetry } from '@blinkbridge/shared';
import type { PatientMachineContext } from '../interaction/patientMachine';
import { getMenuItems } from '../interaction/menus';
import {
  getLocalizedGuidance,
  getLocalizedMenuText,
  getSavedLang,
  LANG_LABELS,
  saveLang,
  type AppLang
} from '../interaction/i18n';
import { getScreenGuidance } from '../interaction/screenGuidance';
import { speakText } from '../interaction/speech';
import { getDemoSessionId } from '../network/usePatientSocket';
import type { BlinkEngineState } from '../vision/useBlinkEngine';
import { MenuIcon } from './MenuIcon';
import { RoomPanel } from './RoomPanel';

export type PatientDisplayMode = 'pictures_voice' | 'large_card' | 'audio_first';

interface PatientViewProps {
  stateName: string;
  context: PatientMachineContext;
  engine: BlinkEngineState;
  serverConnected: boolean;
  showCameraPreview: boolean;
  onToggleCameraPreview: () => void;
  roomTelemetry: RoomTelemetry;
  onRoomCommand: (cmd: RoomCommand, value?: boolean | number) => void;
  onRoomSensors: (tempC: number, lightPct: number) => void;
  onRoomDisconnect: (disconnected: boolean) => void;
  dwellProgressPct: number;
  confirmRemainingSec: number;
  helpCountdownSec: number;
  assistedRemainingSec: number;
  onGoSetup: () => void;
  onGoCalibrate: () => void;
  onOpenGuide: () => void;
  onRestartScanning: () => void;
  onTriggerHelp: () => void;
  onStartAssisted: () => void;
  onStopAssisted: () => void;
  onAssistedRepeat: () => void;
  onAssistedNext: () => void;
  onAssistedCaregiverConfirm: () => void;
  onAssistedCancel: () => void;
  onSetSimulatedClosed: (closed: boolean) => void;
}

export const PatientView: React.FC<PatientViewProps> = ({
  stateName,
  context,
  engine,
  serverConnected,
  showCameraPreview,
  onToggleCameraPreview,
  roomTelemetry,
  onRoomCommand,
  onRoomSensors,
  onRoomDisconnect,
  dwellProgressPct,
  confirmRemainingSec,
  helpCountdownSec,
  assistedRemainingSec,
  onGoSetup,
  onGoCalibrate,
  onOpenGuide,
  onRestartScanning,
  onTriggerHelp,
  onStartAssisted,
  onStopAssisted,
  onAssistedRepeat,
  onAssistedNext,
  onAssistedCaregiverConfirm,
  onAssistedCancel,
  onSetSimulatedClosed
}) => {
  const [mode, setMode] = useState<PatientDisplayMode>('pictures_voice');
  const [lang, setLang] = useState<AppLang>(() => getSavedLang());
  const [muted, setMuted] = useState(false);
  const [showRoomPanel, setShowRoomPanel] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      : false
  );

  const items = getMenuItems(context.menuId, context.careMode);
  const highlightedItem = items[context.highlightedIndex] ?? items[0];
  const isHome = context.careMode === 'home';
  const isAssisted = context.interactionMode === 'assisted';
  const assistedQuestion =
    timings.assistedMode.questions[
      context.assistedQuestionIndex % timings.assistedMode.questions.length
    ] ?? timings.assistedMode.questions[0];

  const guidance = getScreenGuidance({
    stateName,
    careMode: context.careMode,
    requestStatus: context.activeRequest?.status,
    nurseReply: context.nurseReply
  });
  const localizedGuidanceText = guidance
    ? getLocalizedGuidance(lang, stateName, context.careMode, context.activeRequest?.status, guidance.text)
    : '';
  const localizedHighlighted = highlightedItem
    ? getLocalizedMenuText(highlightedItem.id, lang, highlightedItem.label, highlightedItem.spokenLabel)
    : null;

  // Speak Assisted Mode prompts in English only
  const lastAssistedSpokenRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (stateName === 'ASSISTED_ASKING') {
      const key = `ask:${context.assistedQuestionIndex}:${assistedQuestion.id}`;
      if (lastAssistedSpokenRef.current !== key) {
        lastAssistedSpokenRef.current = key;
        speakText(
          `${assistedQuestion.spokenQuestion} ${timings.assistedMode.promptInstruction}`,
          { muted, lang: 'en' }
        );
      }
      return;
    }
    if (stateName === 'ASSISTED_CONFIRM') {
      const key = `confirm:${context.assistedQuestionIndex}:${context.pendingRequest?.displaySummary ?? assistedQuestion.id}`;
      if (lastAssistedSpokenRef.current !== key) {
        lastAssistedSpokenRef.current = key;
        speakText('Send this? Close your eyes until the beep, for yes.', {
          muted,
          lang: 'en'
        });
      }
      return;
    }
    if (stateName !== 'ASSISTED_WAITING') {
      lastAssistedSpokenRef.current = null;
    }
  }, [stateName, context.assistedQuestionIndex, assistedQuestion, context.pendingRequest, muted]);

  // Speak screen guidance once per state/requestId+status; in SCANNING, speak only when the
  // highlighted card actually changes so audio always matches what is on screen.
  const lastSpokenGuidanceRef = React.useRef<string | null>(null);
  const lastSpokenScanKeyRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!guidance || stateName === 'SCANNING') {
      if (stateName !== 'SCANNING') {
        lastSpokenGuidanceRef.current = null;
        lastSpokenScanKeyRef.current = null;
      }
      return;
    }
    const reqId = context.activeRequest?.requestId ?? '';
    const spokenText =
      stateName === 'CONFIRM' && context.pendingRequest
        ? lang === 'en'
          ? `Send ${context.pendingRequest.spokenSummary}? ${localizedGuidanceText}`
          : localizedGuidanceText
        : localizedGuidanceText;

    const dedupKey = `${lang}:${reqId}:${guidance.key}:${spokenText}`;
    if (lastSpokenGuidanceRef.current !== dedupKey) {
      lastSpokenGuidanceRef.current = dedupKey;
      speakText(spokenText, { muted, lang });
    }
  }, [stateName, guidance?.key, localizedGuidanceText, context.pendingRequest, context.activeRequest?.requestId, muted, lang]);

  // Speak highlighted item only when menuId or highlightedIndex changes during SCANNING
  useEffect(() => {
    if (stateName !== 'SCANNING' || !highlightedItem || !localizedHighlighted) return;
    const scanKey = `${lang}:${context.menuId}:${context.highlightedIndex}`;
    if (lastSpokenScanKeyRef.current !== scanKey) {
      lastSpokenScanKeyRef.current = scanKey;
      speakText(localizedHighlighted.spoken, { muted, lang });
    }
  }, [stateName, context.menuId, context.highlightedIndex, highlightedItem, localizedHighlighted, muted, lang]);

  const isResting = stateName === 'RESTING';
  const showRoomInPatient =
    isHome && (showRoomPanel || context.menuId === 'home' || context.menuId === 'fan_speed');

  return (
    <div
      className={`patient-shell ${isResting ? 'resting' : 'active'} ${reducedMotion ? 'reduced-motion' : ''}`}
    >
      {/* Fixed status strip */}
      <header className="patient-status-strip" aria-label="System status">
        {/* Top Row: Brand + Mode on left, Judge/Staff navigation on right */}
        <div className="patient-header-row">
          <div className="status-items">
            <button
              type="button"
              className="patient-brand-lockup"
              onClick={onGoSetup}
              title="Back to Home / Setup"
            >
              <span className="patient-brand-badge">
                <img
                  src={`${import.meta.env.BASE_URL}logo-mark.png`}
                  alt="BlinkBridge"
                  style={{ height: 22, width: 'auto', display: 'block' }}
                />
              </span>
              <span className="patient-brand-name">BlinkBridge</span>
            </button>

            <span className="status-chip neutral">
              Mode: {context.careMode === 'home' ? 'Home' : 'Hospital'} ·{' '}
              {isAssisted ? 'Assisted' : 'Independent'}
            </span>
          </div>

          <div className="status-controls">
            <button
              className={`patient-staff-btn ${isAssisted ? 'sim' : ''}`}
              onClick={isAssisted ? onStopAssisted : onStartAssisted}
              title="Caregiver: Toggle Assisted Mode (single yes/no blink questions)"
            >
              {isAssisted ? 'Stop Assisted Mode' : 'Start Assisted Mode'}
            </button>
            {engine.simulatedMode && (
              <button
                className="patient-staff-btn sim"
                onMouseDown={() => onSetSimulatedClosed(true)}
                onMouseUp={() => onSetSimulatedClosed(false)}
                onMouseLeave={() => onSetSimulatedClosed(false)}
                onTouchStart={() => onSetSimulatedClosed(true)}
                onTouchEnd={() => onSetSimulatedClosed(false)}
              >
                <Eye size={16} /> Hold Blink (SIMULATED)
              </button>
            )}

            <button className="patient-staff-btn" onClick={onOpenGuide}>
              How It Works
            </button>

            <button className="patient-staff-btn" onClick={onGoSetup}>
              <Settings size={15} /> Setup
            </button>

            <a
              className="patient-console-btn"
              href={
                isHome
                  ? `/family/?mode=family&session=${encodeURIComponent(getDemoSessionId())}`
                  : `/nurse/?session=${encodeURIComponent(getDemoSessionId())}`
              }
              target="_blank"
              rel="noreferrer"
            >
              {isHome ? 'Family Console' : 'Nurse Console'}
              <ExternalLink size={15} />
            </a>
          </div>
        </div>

        {/* Bottom Row: Live Telemetry on left, Display & Accessibility controls on right */}
        <div className="patient-sub-row">
          <div className="status-items">
            <span className={`status-chip subtle ${engine.faceLostWarning ? 'urgent' : engine.cameraActive || engine.simulatedMode ? 'ok' : 'warn'}`}>
              <Camera size={14} />
              {engine.simulatedMode
                ? 'Camera: SIMULATED'
                : engine.faceLostWarning
                  ? 'Camera: Face lost (>3s)'
                  : engine.cameraActive
                    ? 'Camera: OK'
                    : 'Camera: Off'}
            </span>

            <span className={`status-chip subtle ${serverConnected ? 'ok' : 'urgent'}`}>
              {serverConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
              {serverConnected ? 'Server: Connected' : 'Server: Offline'}
            </span>

            <span className="status-chip subtle neutral">
              Request: {context.activeRequest ? context.activeRequest.status : 'None'}
            </span>
          </div>

          <div className="status-controls">
            <select
              aria-label="Language"
              className="patient-staff-select compact"
              value={lang}
              onChange={(e) => {
                const next = e.target.value as AppLang;
                setLang(next);
                saveLang(next);
              }}
            >
              {(['en', 'hi', 'mr'] as AppLang[]).map((code) => (
                <option key={code} value={code}>
                  {LANG_LABELS[code]}
                </option>
              ))}
            </select>

            <select
              aria-label="Display mode"
              className="patient-staff-select compact"
              value={mode}
              onChange={(e) => setMode(e.target.value as PatientDisplayMode)}
            >
              <option value="pictures_voice">Pictures + Voice</option>
              <option value="large_card">Large Single Card</option>
              <option value="audio_first">Audio-First</option>
            </select>

            <button
              className="patient-staff-btn compact"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute voice' : 'Mute voice'}
              title={muted ? 'Unmute voice' : 'Mute voice'}
            >
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>

            <button
              className="patient-staff-btn compact"
              onClick={() => setReducedMotion((r) => !r)}
              title="Toggle reduced motion"
            >
              {reducedMotion ? 'Motion: Off' : 'Motion: On'}
            </button>

            <button
              className="patient-staff-btn compact"
              onClick={onToggleCameraPreview}
              title="Caregiver: Show or hide corner camera footage"
            >
              {showCameraPreview ? <Eye size={15} /> : <EyeOff size={15} />}
              {showCameraPreview ? 'Hide Camera' : 'Show Camera'}
            </button>

            {isHome && (
              <button
                className="patient-staff-btn compact"
                onClick={() => setShowRoomPanel((v) => !v)}
                title="Show or hide SIMULATED Room IoT Panel"
              >
                {showRoomPanel ? 'Room: On' : 'Room: Off'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Patient Stage */}
      <main className={`patient-stage ${showRoomInPatient ? 'with-room' : ''}`}>
        <div className="patient-primary-col">
        {guidance && !stateName.startsWith('ASSISTED_') && (
          <div
            className="patient-guidance-banner"
            role="status"
            aria-live="polite"
          >
            <div>{localizedGuidanceText}</div>
            {stateName !== 'RESTING' && stateName !== 'HELP_COUNTDOWN' && stateName !== 'TUTORIAL' && !isAssisted && (
              <div style={{ fontSize: 18, fontWeight: 400, opacity: 0.85, marginTop: 6, color: 'var(--patient-text)' }}>
                {lang === 'hi'
                  ? 'कभी भी आराम के लिए: 3 बार तेज़ पलक झपकाएँ'
                  : lang === 'mr'
                    ? 'कधीही विश्रांतीसाठी: ३ वेळा पटकन डोळे मिचकावा'
                    : 'To rest anytime: blink 3 times fast'}
              </div>
            )}
          </div>
        )}

        {stateName === 'RESTING' && (
          <div className="patient-resting-box">
            <div className="resting-title">Blink 2 times to start</div>
            <div className="resting-sub">
              Close your eyes until the soft beep, open, and repeat once.
            </div>
            <button className="patient-staff-btn" style={{ marginTop: 28 }} onClick={onRestartScanning}>
              Staff: Wake Manually
            </button>
          </div>
        )}

        {stateName === 'SCANNING' && (
          <div style={{ width: '100%', maxWidth: 1120 }}>
            <div className="scanning-header">
              <span>
                {context.menuId === 'pain_severity' && context.selectedPainLocation
                  ? `Pain (${context.selectedPainLocation}) — How bad?`
                  : context.menuId === 'root'
                    ? 'Choose an option'
                    : context.menuId.replace('_', ' ').toUpperCase()}
              </span>
              {context.isPaused && (
                <span className="paused-pill">
                  Eyes closed — holding selection ({Math.round(engine.closureElapsedMs)} ms / {timings.blink.beepAtMs} ms)
                </span>
              )}
            </div>

            {mode === 'pictures_voice' && (
              <div className="patient-tile-grid">
                {items.map((item, idx) => {
                  const isHighlighted = idx === context.highlightedIndex;
                  const isHelp = item.kind === 'help';
                  const loc = getLocalizedMenuText(item.id, lang, item.label, item.spokenLabel);
                  return (
                    <div
                      key={item.id}
                      className={`patient-tile ${isHighlighted ? 'highlighted' : ''} ${isHelp ? 'urgent-tile' : ''}`}
                    >
                      <MenuIcon name={item.icon} size={52} />
                      <div className="patient-tile-label">{loc.label}</div>
                      <div className="dwell-bar-track">
                        <div
                          className="dwell-bar-fill"
                          style={{ width: `${isHighlighted ? dwellProgressPct : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {mode === 'large_card' && highlightedItem && localizedHighlighted && (
              <div className="patient-single-card">
                <MenuIcon name={highlightedItem.icon} size={96} />
                <div style={{ fontSize: 52, fontWeight: 700, marginTop: 18 }}>
                  {localizedHighlighted.label}
                </div>
                <div className="dwell-bar-track" style={{ width: '80%', marginTop: 24 }}>
                  <div className="dwell-bar-fill" style={{ width: `${dwellProgressPct}%` }} />
                </div>
              </div>
            )}

            {mode === 'audio_first' && highlightedItem && localizedHighlighted && (
              <div className="patient-center-card">
                <Volume2 size={64} style={{ color: 'var(--patient-highlight)' }} />
                <div style={{ fontSize: 44, fontWeight: 700, marginTop: 16 }}>
                  {localizedHighlighted.spoken}
                </div>
                <div style={{ fontSize: 22, opacity: 0.85, marginTop: 10 }}>
                  Close eyes until the beep to select
                </div>
              </div>
            )}
          </div>
        )}

        {stateName === 'CONFIRM' && context.pendingRequest && (
          <div className="patient-center-card">
            <div style={{ fontSize: 42, fontWeight: 700, color: 'var(--patient-highlight)' }}>
              Send {context.pendingRequest.displaySummary}?
            </div>
            <div style={{ fontSize: 28, marginTop: 18 }}>
              Close eyes until beep = <strong>YES</strong>
            </div>
            <div style={{ fontSize: 22, opacity: 0.85, marginTop: 10 }}>
              No blink within {confirmRemainingSec} s = Cancel
            </div>
          </div>
        )}

        {stateName === 'HELP_COUNTDOWN' && (
          <div className="patient-center-card urgent-border">
            <AlertTriangle size={68} style={{ color: 'var(--patient-urgent)' }} />
            <div style={{ fontSize: 44, fontWeight: 700, marginTop: 14 }}>
              Sending HELP in {helpCountdownSec} s
            </div>
            <div style={{ fontSize: 26, marginTop: 14 }}>
              Close eyes until beep to CANCEL
            </div>
          </div>
        )}

        {(stateName === 'ASSISTED_ASKING' || stateName === 'ASSISTED_WAITING') && (
          <div className="patient-center-card" style={{ maxWidth: 760, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
              <span className="status-chip ok">
                Assisted Mode · Question {context.assistedQuestionIndex + 1} of{' '}
                {timings.assistedMode.questions.length}
              </span>
              {context.assistedPausedByCamera && (
                <span className="status-chip urgent">
                  <AlertTriangle size={15} /> Camera cannot see eyes — Paused
                </span>
              )}
            </div>

            <MenuIcon name={assistedQuestion.icon as any} size={92} />

            <div style={{ fontSize: 44, fontWeight: 700, marginTop: 14, color: 'var(--patient-highlight)' }}>
              {assistedQuestion.label}
            </div>

            <div style={{ fontSize: 26, marginTop: 12 }}>
              {timings.assistedMode.promptInstruction}
            </div>

            {stateName === 'ASSISTED_WAITING' && !context.assistedTimedOut && (
              <div style={{ fontSize: 20, opacity: 0.85, marginTop: 14 }}>
                {context.assistedPausedByCamera
                  ? 'Waiting for camera to see eyes again…'
                  : `Waiting for long blink (700–3000 ms) · ${assistedRemainingSec} s remaining`}
              </div>
            )}

            {context.assistedTimedOut && (
              <div
                style={{
                  marginTop: 18,
                  padding: '14px 18px',
                  borderRadius: 14,
                  background: 'rgba(251, 191, 36, 0.14)',
                  border: '2px solid var(--patient-highlight)'
                }}
              >
                <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--patient-highlight)' }}>
                  NO ANSWER
                </div>
                <div style={{ fontSize: 16, opacity: 0.9, marginTop: 4 }}>
                  No long blink before timeout (never treated as &ldquo;no&rdquo;). Caregiver options:
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                  <button className="patient-staff-btn" onClick={onAssistedRepeat}>
                    Repeat Question
                  </button>
                  <button className="patient-staff-btn" onClick={onAssistedNext}>
                    Next Question
                  </button>
                  <button className="patient-staff-btn" onClick={onStopAssisted}>
                    Stop Assisted Mode
                  </button>
                </div>
              </div>
            )}

            {!context.assistedTimedOut && (
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 22, flexWrap: 'wrap' }}>
                <button className="patient-staff-btn" onClick={onAssistedNext}>
                  Caregiver: Next Question
                </button>
                <button className="patient-staff-btn" onClick={onStopAssisted}>
                  Stop Assisted Mode
                </button>
              </div>
            )}
          </div>
        )}

        {stateName === 'ASSISTED_CONFIRM' && context.pendingRequest && (
          <div className="patient-center-card" style={{ maxWidth: 760, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
              <span className="status-chip ok">Assisted Mode · Confirm</span>
              {context.assistedPausedByCamera && (
                <span className="status-chip urgent">
                  <AlertTriangle size={15} /> Camera cannot see eyes — Paused
                </span>
              )}
            </div>

            <MenuIcon name={assistedQuestion.icon as any} size={76} />

            <div style={{ fontSize: 42, fontWeight: 700, color: 'var(--patient-highlight)', marginTop: 12 }}>
              Send this? ({context.pendingRequest.displaySummary})
            </div>
            <div style={{ fontSize: 26, marginTop: 14 }}>
              Close eyes until beep = <strong>YES, SEND</strong>
            </div>
            <div style={{ fontSize: 20, opacity: 0.85, marginTop: 10 }}>
              {context.assistedPausedByCamera
                ? 'Paused while eyes are not visible'
                : `Timeout in ${confirmRemainingSec} s`}
            </div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 22, flexWrap: 'wrap' }}>
              <button className="patient-console-btn" onClick={onAssistedCaregiverConfirm}>
                Caregiver: Confirm &amp; Send
              </button>
              <button className="patient-staff-btn" onClick={onAssistedCancel}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {stateName === 'TRACKING' && context.activeRequest && (
          <div className={`patient-center-card ${context.activeRequest.status === 'NOT_DELIVERED' ? 'urgent-border' : ''}`}>
            <div
              className="tracking-status-badge"
              style={
                context.activeRequest.status === 'NOT_DELIVERED'
                  ? { background: 'var(--patient-urgent)', color: '#ffffff' }
                  : context.activeRequest.status === 'COMING' || context.activeRequest.status === 'DONE'
                    ? { background: 'var(--patient-success)', color: '#0b1b26' }
                    : undefined
              }
            >
              {context.activeRequest.status === 'NOT_DELIVERED'
                ? 'NOT DELIVERED'
                : context.activeRequest.status}
            </div>
            <div style={{ fontSize: 38, fontWeight: 700, marginTop: 16 }}>
              {context.pendingRequest?.displaySummary ?? context.activeRequest.detail}
            </div>
            <div style={{ fontSize: 22, opacity: 0.9, marginTop: 12 }}>
              {context.activeRequest.status === 'NOT_DELIVERED'
                ? `Not delivered to ${isHome ? 'family' : 'nurse'} console — retrying automatically with same ID.`
                : context.nurseReply
                  ? `${isHome ? 'Family' : 'Nurse'} reply: ${context.nurseReply}`
                  : serverConnected
                    ? `Waiting for ${isHome ? 'family' : 'nurse'} acknowledgement…`
                    : 'Server offline — retrying automatically.'}
            </div>
            <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 28, flexWrap: 'wrap' }}>
              {isAssisted ? (
                <>
                  <button className="patient-staff-btn" onClick={onAssistedNext}>
                    Next Assisted Question
                  </button>
                  <button className="patient-staff-btn" onClick={onAssistedRepeat}>
                    Repeat Question
                  </button>
                  <button className="patient-staff-btn" onClick={onStopAssisted}>
                    Stop Assisted Mode
                  </button>
                </>
              ) : (
                <>
                  <button className="patient-urgent-btn" onClick={onTriggerHelp}>
                    <AlertTriangle size={24} /> HELP
                  </button>
                  <button className="patient-staff-btn" onClick={onRestartScanning}>
                    Double blink to open menu / call Help
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        </div>

        {showRoomInPatient && (
          <div className="patient-room-col">
            <RoomPanel
              compact
              telemetry={roomTelemetry}
              onCommand={onRoomCommand}
              onChangeSensors={onRoomSensors}
              onToggleDisconnect={onRoomDisconnect}
            />
          </div>
        )}
      </main>
    </div>
  );
};

