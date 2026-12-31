import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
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
  getUiStrings,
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
  onGoSetup: () => void;
  onGoCalibrate: () => void;
  onOpenGuide: () => void;
  onRestartScanning: () => void;
  onTriggerHelp: () => void;
  onEnableWatchMode: () => void;
  onDisableWatchMode: () => void;
  onSetSimulatedClosed: (closed: boolean) => void;
  onSetSimulatedHeadMove: (moved: boolean) => void;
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
  onGoSetup,
  onGoCalibrate,
  onOpenGuide,
  onRestartScanning,
  onTriggerHelp,
  onEnableWatchMode,
  onDisableWatchMode,
  onSetSimulatedClosed,
  onSetSimulatedHeadMove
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
  const ui = getUiStrings(lang);
  const responderName = isHome
    ? lang === 'hi'
      ? 'परिवार'
      : lang === 'mr'
        ? 'कुटुंब'
        : 'family'
    : lang === 'hi' || lang === 'mr'
      ? 'नर्स'
      : 'nurse';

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

  // Speak Watch Mode prompt up to 3 times when activity is detected
  const lastWatchSpokenRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (stateName === 'WATCH' && context.watchPhase === 'prompting' && !context.watchPausedByCamera) {
      const key = `watch:${context.watchPromptCount}`;
      if (lastWatchSpokenRef.current !== key) {
        lastWatchSpokenRef.current = key;
        speakText(timings.watchMode.promptText, { muted, lang: 'en' });
      }
    } else if (stateName !== 'WATCH' || context.watchPhase !== 'prompting') {
      lastWatchSpokenRef.current = null;
    }
  }, [stateName, context.watchPhase, context.watchPromptCount, context.watchPausedByCamera, muted]);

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
              className="patient-staff-btn compact"
              onClick={onGoSetup}
              title="Back to Setup"
            >
              <ArrowLeft size={14} />
              {lang === 'hi' ? 'वापस' : lang === 'mr' ? 'मागे' : 'Back'}
            </button>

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
              {ui.modeLabel}: {context.careMode === 'home' ? ui.homeMode : ui.hospitalMode}
            </span>
          </div>

          <div className="status-controls">
            <button
              className={`patient-staff-btn ${context.watchModeEnabled ? 'sim' : ''}`}
              onClick={context.watchModeEnabled ? onDisableWatchMode : onEnableWatchMode}
              title="Staff / Family only: Toggle Watch Mode"
            >
              {context.watchModeEnabled ? ui.watchOn : ui.watchOff}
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
                <Eye size={16} /> {ui.holdBlinkSim}
              </button>
            )}

            <button className="patient-staff-btn" onClick={onOpenGuide}>
              {ui.howItWorks}
            </button>

            <button className="patient-staff-btn" onClick={onGoSetup}>
              <Settings size={15} /> {ui.setup}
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
              {isHome ? ui.familyConsole : ui.nurseConsole}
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
                ? ui.cameraSimulated
                : engine.faceLostWarning
                  ? ui.cameraFaceLost
                  : engine.cameraActive
                    ? ui.cameraOk
                    : ui.cameraOff}
            </span>

            <span className={`status-chip subtle ${serverConnected ? 'ok' : 'urgent'}`}>
              {serverConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
              {serverConnected ? ui.serverConnected : ui.serverOffline}
            </span>

            <span className="status-chip subtle neutral">
              {ui.requestLabel}:{' '}
              {context.activeRequest
                ? (ui.statusLabels[context.activeRequest.status] ?? context.activeRequest.status)
                : ui.requestNone}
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
              <option value="pictures_voice">{ui.picturesVoice}</option>
              <option value="large_card">{ui.largeCard}</option>
              <option value="audio_first">{ui.audioFirst}</option>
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
              {reducedMotion ? ui.motionOff : ui.motionOn}
            </button>

            <button
              className="patient-staff-btn compact"
              onClick={onToggleCameraPreview}
              title="Caregiver: Show or hide corner camera footage"
            >
              {showCameraPreview ? <Eye size={15} /> : <EyeOff size={15} />}
              {showCameraPreview ? ui.hideCamera : ui.showCamera}
            </button>

            {isHome && (
              <button
                className="patient-staff-btn compact"
                onClick={() => setShowRoomPanel((v) => !v)}
                title="Show or hide SIMULATED Room IoT Panel"
              >
                {showRoomPanel ? ui.roomOn : ui.roomOff}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Patient Stage */}
      <main className={`patient-stage ${showRoomInPatient ? 'with-room' : ''}`}>
        <div className="patient-primary-col">
          {guidance && (
            <div
              className="patient-guidance-banner"
              role="status"
              aria-live="polite"
            >
              <div>{localizedGuidanceText}</div>
              {stateName !== 'RESTING' && stateName !== 'HELP_COUNTDOWN' && stateName !== 'TUTORIAL' && (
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

          {stateName === 'WATCH' && (
          <div className="patient-center-card" style={{ maxWidth: 780, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
              <span className="status-chip ok">Watch Mode (Staff / Family)</span>
              {context.watchPausedByCamera && (
                <span className="status-chip urgent">
                  <AlertTriangle size={15} /> Camera lost — check patient camera
                </span>
              )}
            </div>

            {context.watchPhase === 'monitoring' && (
              <>
                <Eye size={72} style={{ color: 'var(--patient-highlight)' }} />
                <div style={{ fontSize: 38, fontWeight: 700, marginTop: 14 }}>
                  Watching for eyes open (3 s) or head movement (1 s)
                </div>
                <div style={{ fontSize: 20, opacity: 0.85, marginTop: 10 }}>
                  Alerts at most once every 2 minutes. No automatic home control.
                </div>
              </>
            )}

            {context.watchPhase === 'prompting' && (
              <>
                <Volume2 size={72} style={{ color: 'var(--patient-highlight)' }} />
                <div style={{ fontSize: 34, fontWeight: 700, marginTop: 14, color: 'var(--patient-highlight)' }}>
                  Activity detected, please check the patient
                </div>
                <div style={{ fontSize: 24, marginTop: 12 }}>
                  {timings.watchMode.promptText}
                </div>
                <div style={{ fontSize: 19, opacity: 0.85, marginTop: 10 }}>
                  Prompt {context.watchPromptCount} / {timings.watchMode.maxPromptRepeats} · Long blinks:{' '}
                  {context.watchLongBlinkCount} / {timings.watchMode.requiredLongBlinks}
                </div>
              </>
            )}

            {context.watchPhase === 'no_answer' && (
              <>
                <AlertTriangle size={72} style={{ color: 'var(--patient-highlight)' }} />
                <div style={{ fontSize: 38, fontWeight: 700, marginTop: 14, color: 'var(--patient-highlight)' }}>
                  Recorded: no answer
                </div>
                <div style={{ fontSize: 20, opacity: 0.85, marginTop: 10 }}>
                  Spoken prompt repeated 3 times with no response. Monitoring continues.
                </div>
              </>
            )}

            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 22, flexWrap: 'wrap' }}>
              {engine.simulatedMode && (
                <button
                  className="patient-staff-btn sim"
                  onMouseDown={() => onSetSimulatedHeadMove(true)}
                  onMouseUp={() => onSetSimulatedHeadMove(false)}
                  onMouseLeave={() => onSetSimulatedHeadMove(false)}
                  onTouchStart={() => onSetSimulatedHeadMove(true)}
                  onTouchEnd={() => onSetSimulatedHeadMove(false)}
                >
                  Hold Head Movement (SIMULATED)
                </button>
              )}
              <button className="patient-staff-btn" onClick={onDisableWatchMode}>
                Staff: Exit Watch Mode
              </button>
            </div>
          </div>
        )}

        {stateName === 'RESTING' && (
          <div className="patient-resting-box">
            <div className="resting-title">{ui.restingTitle}</div>
            <div className="resting-sub">{ui.restingSub}</div>
            <button className="patient-staff-btn" style={{ marginTop: 28 }} onClick={onRestartScanning}>
              {ui.staffWakeManually}
            </button>
          </div>
        )}

        {stateName === 'SCANNING' && (
          <div style={{ width: '100%', maxWidth: 1120 }}>
            {context.watchModeEnabled && context.watchLabel && (
              <div
                className="status-chip ok"
                style={{ marginBottom: 12, fontSize: 16, padding: '8px 16px' }}
              >
                {context.watchLabel}
              </div>
            )}
            <div className="scanning-header">
              <span>
                {context.menuId === 'pain_severity' && context.selectedPainLocation
                  ? ui.painHowBad(
                      getLocalizedMenuText(
                        context.selectedPainLocation === 'back' ? 'back_pain' : context.selectedPainLocation,
                        lang,
                        context.selectedPainLocation,
                        context.selectedPainLocation
                      ).label
                    )
                  : context.menuId === 'root'
                    ? ui.chooseOption
                    : (ui.menuHeaders[context.menuId] ?? context.menuId.replace('_', ' ').toUpperCase())}
              </span>
              {context.isPaused && (
                <span className="paused-pill">
                  {ui.holdingSelection(Math.round(engine.closureElapsedMs), timings.blink.beepAtMs)}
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
                    {ui.closeEyesSelect}
                  </div>
                </div>
              )}
            </div>
          )}

          {stateName === 'CONFIRM' && context.pendingRequest && (
            <div className="patient-center-card">
              <div style={{ fontSize: 42, fontWeight: 700, color: 'var(--patient-highlight)' }}>
                {ui.sendConfirmTitle(context.pendingRequest.displaySummary)}
              </div>
              <div style={{ fontSize: 28, marginTop: 18 }}>
                {ui.closeEyesYes}
              </div>
              <div style={{ fontSize: 22, opacity: 0.85, marginTop: 10 }}>
                {ui.noBlinkCancel(confirmRemainingSec)}
              </div>
            </div>
          )}

          {stateName === 'HELP_COUNTDOWN' && (
            <div className="patient-center-card urgent-border">
              <AlertTriangle size={68} style={{ color: 'var(--patient-urgent)' }} />
              <div style={{ fontSize: 44, fontWeight: 700, marginTop: 14 }}>
                {ui.sendingHelpIn(helpCountdownSec)}
              </div>
              <div style={{ fontSize: 26, marginTop: 14 }}>
                {ui.closeEyesCancel}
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
                {ui.statusLabels[context.activeRequest.status] ?? context.activeRequest.status}
              </div>
              <div style={{ fontSize: 38, fontWeight: 700, marginTop: 16 }}>
                {context.pendingRequest?.displaySummary ?? context.activeRequest.detail}
              </div>
              <div style={{ fontSize: 22, opacity: 0.9, marginTop: 12 }}>
                {context.activeRequest.status === 'NOT_DELIVERED'
                  ? ui.notDeliveredDesc(responderName)
                  : context.nurseReply
                    ? ui.replyPrefix(responderName, context.nurseReply)
                    : serverConnected
                      ? ui.waitingAck(responderName)
                      : ui.serverOfflineRetry}
              </div>
              <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 28, flexWrap: 'wrap' }}>
                <button className="patient-urgent-btn" onClick={onTriggerHelp}>
                  <AlertTriangle size={24} /> {ui.helpBtn}
                </button>
                <button className="patient-staff-btn" onClick={onRestartScanning}>
                  {ui.doubleBlinkMenu}
                </button>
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

