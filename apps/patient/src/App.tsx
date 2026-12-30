import React, { useEffect, useRef, useState } from 'react';
import { useMachine } from '@xstate/react';
import { timings, type RoomTelemetry } from '@blinkbridge/shared';
import { AnimatedGuideView } from './components/AnimatedGuideView';
import { CameraCornerPreview } from './components/CameraCornerPreview';
import { PatientView } from './components/PatientView';
import { SetupView } from './components/SetupView';
import { patientMachine } from './interaction/patientMachine';
import { SimulatedRoomGateway } from './iot/simulatedGateway';
import { DeliveryTracker } from './network/deliveryTracker';
import { usePatientSocket } from './network/usePatientSocket';
import { useBlinkEngine } from './vision/useBlinkEngine';
import { WatchActivityDetector } from './vision/watchDetector';

export function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [snapshot, send] = useMachine(patientMachine);

  const [showCameraPreview, setShowCameraPreview] = useState(true);
  const gatewayRef = useRef<SimulatedRoomGateway | null>(null);
  if (!gatewayRef.current) {
    gatewayRef.current = new SimulatedRoomGateway();
  }
  const [roomTelemetry, setRoomTelemetry] = useState<RoomTelemetry>(() => gatewayRef.current!.getState());
  const [dwellProgressPct, setDwellProgressPct] = useState(0);
  const [confirmRemainingSec, setConfirmRemainingSec] = useState(
    Math.ceil(timings.stateMachine.confirmTimeoutMs / 1000)
  );
  const [helpCountdownSec, setHelpCountdownSec] = useState(
    Math.ceil(timings.stateMachine.helpCountdownMs / 1000)
  );

  const {
    state: engine,
    startCamera,
    stopCamera,
    enableSimulatedMode,
    setSimulatedClosed,
    setSimulatedHeadMove,
    runCalibration
  } = useBlinkEngine(videoRef, {
    onClosureStart: () => send({ type: 'CLOSURE_START' }),
    onClosureDiscarded: () => send({ type: 'CLOSURE_DISCARDED' }),
    onBlink: (blink) => send({ type: 'BLINK', blink })
  });

  const watchDetectorRef = useRef<WatchActivityDetector | null>(null);
  if (!watchDetectorRef.current) {
    watchDetectorRef.current = new WatchActivityDetector();
  }

  // Auto-start camera by default on first load (gracefully falls back if permission denied)
  const autoStartedCameraRef = useRef(false);
  useEffect(() => {
    if (autoStartedCameraRef.current) return;
    autoStartedCameraRef.current = true;
    void startCamera();
  }, [startCamera]);

  const stateName = String(snapshot.value);
  const isSetup = stateName === 'SETUP' || stateName === 'CALIBRATE';
  const isGuide = stateName === 'TUTORIAL';
  const trackerRef = useRef<DeliveryTracker | null>(null);
  const lastIotCmdIdRef = useRef<string | null>(null);

  // Subscribe to RoomDeviceGateway and run periodic automation ticks
  useEffect(() => {
    const gw = gatewayRef.current!;
    const unsub = gw.subscribe(setRoomTelemetry);
    const id = window.setInterval(() => gw.tickAutomation(), 2000);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, []);

  // Notify gateway of patient awake/rest/P1 state and execute instant eye-selected Home IoT actions
  useEffect(() => {
    const gw = gatewayRef.current!;
    const req = snapshot.context.activeRequest;
    // No automatic home control while Watch Mode is active
    const priority1Active =
      !snapshot.context.watchModeEnabled &&
      snapshot.context.careMode === 'home' &&
      Boolean(req && req.priority === 1 && req.status !== 'DONE');

    gw.notifyPatientContext({
      isAwake:
        !snapshot.context.watchModeEnabled &&
        (stateName === 'SCANNING' || stateName === 'CONFIRM' || stateName === 'TRACKING'),
      isResting: snapshot.context.watchModeEnabled || stateName === 'RESTING',
      priority1Active
    });

    const iotCmd = snapshot.context.lastIotCommand;
    if (iotCmd && lastIotCmdIdRef.current !== iotCmd.id) {
      lastIotCmdIdRef.current = iotCmd.id;
      if (iotCmd.detail.startsWith('fan_speed:')) {
        const level = Number(iotCmd.detail.split(':')[1] ?? '0');
        void gw.sendCommand('fan_speed', level);
      } else if (iotCmd.detail === 'light_toggle') {
        void gw.sendCommand(gw.getState().lightOn ? 'light_off' : 'light_on');
      } else if (iotCmd.detail === 'auto_toggle') {
        void gw.sendCommand('set_auto', !gw.getState().autoEnabled);
      } else if (iotCmd.detail === 'buzz_off') {
        void gw.sendCommand('buzz_off');
      }
    }
  }, [stateName, snapshot.context.careMode, snapshot.context.activeRequest, snapshot.context.lastIotCommand]);

  const { connected: serverConnected, sendRequest, sendWatchAlert } = usePatientSocket({
    bedId: snapshot.context.bedId,
    careMode: snapshot.context.careMode,
    cameraOk: engine.cameraActive || engine.simulatedMode,
    faceDetected: engine.faceDetected,
    onRequestUpdate: (requestId, status, nurseReply) => {
      trackerRef.current?.notifyStatus(requestId, status);
      send({ type: 'REQUEST_STATUS_UPDATE', requestId, status, nurseReply });
    }
  });

  // Transmit activeRequest and watch for RECEIVED within ackTimeoutMs (including offline)
  const activeReqId = snapshot.context.activeRequest?.requestId ?? null;
  const activeReqStatus = snapshot.context.activeRequest?.status ?? null;

  useEffect(() => {
    const req = snapshot.context.activeRequest;
    if (stateName !== 'TRACKING' || !req) {
      trackerRef.current?.stop();
      return;
    }

    const tracker = new DeliveryTracker({
      onNotDelivered: (requestId) => {
        send({ type: 'REQUEST_STATUS_UPDATE', requestId, status: 'NOT_DELIVERED' });
      },
      onAttemptSend: (r) => {
        sendRequest(r);
      }
    });
    trackerRef.current = tracker;
    tracker.start(req);

    return () => {
      tracker.stop();
      if (trackerRef.current === tracker) {
        trackerRef.current = null;
      }
    };
    // Start a fresh watch only when a new activeRequest is created in TRACKING
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateName, activeReqId, send, sendRequest]);

  useEffect(() => {
    if (activeReqId && activeReqStatus) {
      trackerRef.current?.notifyStatus(activeReqId, activeReqStatus);
    }
  }, [activeReqId, activeReqStatus]);

  const dwellElapsedRef = useRef(0);

  // Reset dwell progress only when menuId, highlightedIndex, or leaving SCANNING changes
  useEffect(() => {
    dwellElapsedRef.current = 0;
    setDwellProgressPct(0);
  }, [stateName, snapshot.context.menuId, snapshot.context.highlightedIndex]);

  // Scanning dwell timer (pauses while eyes are closed without resetting elapsed!)
  useEffect(() => {
    if (stateName !== 'SCANNING' || snapshot.context.isPaused) {
      return;
    }

    const stepMs = 50;
    const dwellMs = timings.stateMachine.scanDwellMs;

    const id = window.setInterval(() => {
      dwellElapsedRef.current += stepMs;
      setDwellProgressPct(Math.min(100, Math.round((dwellElapsedRef.current / dwellMs) * 100)));
      if (dwellElapsedRef.current >= dwellMs) {
        dwellElapsedRef.current = 0;
        send({ type: 'SCAN_TICK' });
      }
    }, stepMs);

    return () => window.clearInterval(id);
  }, [
    stateName,
    snapshot.context.isPaused,
    snapshot.context.menuId,
    snapshot.context.highlightedIndex,
    send
  ]);

  // Confirm 6s timeout
  useEffect(() => {
    if (stateName !== 'CONFIRM') return;
    let remaining = timings.stateMachine.confirmTimeoutMs;
    setConfirmRemainingSec(Math.ceil(remaining / 1000));

    const id = window.setInterval(() => {
      remaining -= 200;
      setConfirmRemainingSec(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining <= 0) {
        window.clearInterval(id);
        send({ type: 'CONFIRM_TIMEOUT' });
      }
    }, 200);

    return () => window.clearInterval(id);
  }, [stateName, send]);

  // Help 5s countdown
  useEffect(() => {
    if (stateName !== 'HELP_COUNTDOWN') return;
    let remaining = timings.stateMachine.helpCountdownMs;
    setHelpCountdownSec(Math.ceil(remaining / 1000));

    const id = window.setInterval(() => {
      remaining -= 200;
      setHelpCountdownSec(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining <= 0) {
        window.clearInterval(id);
        send({ type: 'HELP_COUNTDOWN_DONE' });
      }
    }, 200);

    return () => window.clearInterval(id);
  }, [stateName, send]);

  // Watch Mode: camera-lost pause & responder warning + activity detection
  const lastWatchCamLostRef = useRef(false);
  const lastWatchPhaseSentRef = useRef<string | null>(null);
  const engineWatchRef = useRef(engine);
  engineWatchRef.current = engine;

  useEffect(() => {
    if (stateName !== 'WATCH') {
      watchDetectorRef.current?.resetAll();
      lastWatchCamLostRef.current = false;
      return;
    }

    const id = window.setInterval(() => {
      const eng = engineWatchRef.current;
      const cameraLost =
        !eng.simulatedMode &&
        (!eng.cameraActive || !eng.faceDetected || eng.faceLostWarning);

      if (cameraLost !== lastWatchCamLostRef.current) {
        lastWatchCamLostRef.current = cameraLost;
        send({ type: cameraLost ? 'WATCH_CAMERA_LOST' : 'WATCH_CAMERA_OK' });
        if (cameraLost) {
          sendWatchAlert({
            v: 1,
            type: 'watch_alert',
            bedId: snapshot.context.bedId,
            careMode: snapshot.context.careMode,
            event: 'camera_lost',
            message: 'Camera lost — please check patient camera',
            timestamp: Date.now()
          });
        }
      }

      if (cameraLost) {
        watchDetectorRef.current?.reset();
        return;
      }

      const out = watchDetectorRef.current!.update({
        timestampMs: Date.now(),
        faceDetected: eng.simulatedMode ? true : eng.faceDetected,
        isClosed: eng.isClosed,
        yawDeg: eng.yawDeg,
        pitchDeg: eng.pitchDeg,
        faceCenter: eng.faceCenter,
        simulatedHeadMoved: eng.simulatedHeadMoved
      });

      if (out.activityDetected) {
        send({ type: 'WATCH_ACTIVITY_DETECTED' });
        sendWatchAlert({
          v: 1,
          type: 'watch_alert',
          bedId: snapshot.context.bedId,
          careMode: snapshot.context.careMode,
          event: 'activity_detected',
          message: 'Activity detected, please check the patient',
          timestamp: Date.now()
        });
      }
    }, 200);

    return () => window.clearInterval(id);
  }, [stateName, snapshot.context.bedId, snapshot.context.careMode, send, sendWatchAlert]);

  // Watch Mode: repeat spoken prompt up to 3 times, otherwise record "no answer"
  useEffect(() => {
    if (
      stateName !== 'WATCH' ||
      snapshot.context.watchPhase !== 'prompting' ||
      snapshot.context.watchPausedByCamera
    ) {
      return;
    }

    const id = window.setTimeout(() => {
      if (snapshot.context.watchPromptCount < timings.watchMode.maxPromptRepeats) {
        send({ type: 'WATCH_PROMPT_RETRY' });
      } else {
        send({ type: 'WATCH_NO_ANSWER' });
        sendWatchAlert({
          v: 1,
          type: 'watch_alert',
          bedId: snapshot.context.bedId,
          careMode: snapshot.context.careMode,
          event: 'no_answer',
          message: 'Watch Mode: no answer after 3 prompts',
          timestamp: Date.now()
        });
      }
    }, timings.watchMode.promptWaitMs);

    return () => window.clearTimeout(id);
  }, [
    stateName,
    snapshot.context.watchPhase,
    snapshot.context.watchPromptCount,
    snapshot.context.watchPausedByCamera,
    snapshot.context.bedId,
    snapshot.context.careMode,
    send,
    sendWatchAlert
  ]);

  // Watch Mode: notify responder when 2 long blinks open Yes/No & Needs
  useEffect(() => {
    if (
      snapshot.context.watchModeEnabled &&
      snapshot.context.watchPhase === 'response_seen' &&
      lastWatchPhaseSentRef.current !== 'response_seen'
    ) {
      lastWatchPhaseSentRef.current = 'response_seen';
      sendWatchAlert({
        v: 1,
        type: 'watch_alert',
        bedId: snapshot.context.bedId,
        careMode: snapshot.context.careMode,
        event: 'response_seen',
        message: 'Response seen, staff to confirm',
        timestamp: Date.now()
      });
    } else if (snapshot.context.watchPhase !== 'response_seen') {
      lastWatchPhaseSentRef.current = null;
    }
  }, [
    snapshot.context.watchModeEnabled,
    snapshot.context.watchPhase,
    snapshot.context.bedId,
    snapshot.context.careMode,
    sendWatchAlert
  ]);

  const handleRunCalibration = async () => {
    const res = await runCalibration();
    if (res?.ok && stateName === 'CALIBRATE') {
      send({ type: 'CALIBRATION_DONE' });
    }
  };

  return (
    <>
      {!isSetup && !isGuide && (
        <CameraCornerPreview
          videoRef={videoRef}
          engine={engine}
          visible={showCameraPreview}
        />
      )}

      {isGuide ? (
        <AnimatedGuideView
          careMode={snapshot.context.careMode}
          onStartUsing={() => send({ type: 'SKIP_TUTORIAL' })}
          onBackToSetup={() => send({ type: 'GO_SETUP' })}
        />
      ) : isSetup ? (
        <SetupView
          videoRef={videoRef}
          engine={engine}
          careMode={snapshot.context.careMode}
          onChangeCareMode={(careMode) => send({ type: 'SET_CARE_MODE', careMode })}
          roomTelemetry={roomTelemetry}
          onRoomCommand={(cmd, val) => void gatewayRef.current!.sendCommand(cmd, val)}
          onRoomSensors={(tempC, lightPct) => gatewayRef.current!.setSimulatedSensors(tempC, lightPct)}
          onRoomDisconnect={(disc) => gatewayRef.current!.setDisconnected(disc)}
          onStartCamera={() => void startCamera()}
          onStopCamera={stopCamera}
          onToggleSimulated={enableSimulatedMode}
          onSetSimulatedClosed={setSimulatedClosed}
          onRunCalibration={() => void handleRunCalibration()}
          onEnterTutorial={() => send({ type: 'OPEN_GUIDE' })}
          onEnterPatient={() => send({ type: 'SKIP_TUTORIAL' })}
          onEnterWatchMode={() => send({ type: 'ENABLE_WATCH_MODE' })}
        />
      ) : (
        <PatientView
          stateName={stateName}
          context={snapshot.context}
          engine={engine}
          serverConnected={serverConnected}
          showCameraPreview={showCameraPreview}
          onToggleCameraPreview={() => setShowCameraPreview((v) => !v)}
          roomTelemetry={roomTelemetry}
          onRoomCommand={(cmd, val) => void gatewayRef.current!.sendCommand(cmd, val)}
          onRoomSensors={(tempC, lightPct) => gatewayRef.current!.setSimulatedSensors(tempC, lightPct)}
          onRoomDisconnect={(disc) => gatewayRef.current!.setDisconnected(disc)}
          dwellProgressPct={dwellProgressPct}
          confirmRemainingSec={confirmRemainingSec}
          helpCountdownSec={helpCountdownSec}
          onGoSetup={() => send({ type: 'GO_SETUP' })}
          onGoCalibrate={() => send({ type: 'GO_CALIBRATE' })}
          onOpenGuide={() => send({ type: 'OPEN_GUIDE' })}
          onRestartScanning={() => send({ type: 'RESTART_SCANNING' })}
          onTriggerHelp={() => send({ type: 'TRIGGER_HELP' })}
          onEnableWatchMode={() => send({ type: 'ENABLE_WATCH_MODE' })}
          onDisableWatchMode={() => send({ type: 'DISABLE_WATCH_MODE' })}
          onSetSimulatedClosed={setSimulatedClosed}
          onSetSimulatedHeadMove={setSimulatedHeadMove}
        />
      )}
    </>
  );
}

export default App;
