import { useCallback, useEffect, useRef, useState } from 'react';
import {
  timings,
  type BlinkEvent,
  type CalibrationRecord
} from '@blinkbridge/shared';
import {
  BlinkClassifier,
  BlinkSegmenter,
  BlinkSignalFilter,
  computeCalibration,
  playDoubleBeep,
  playSoftBeep,
  type CalibrationResult,
  type RawEyeSample
} from '../blink';
import type { WorkerResultMessage, WorkerStatusMessage } from './vision.worker';

export type CalibrationPhase = 'idle' | 'collecting_open' | 'collecting_closed' | 'done' | 'failed';

export interface BlinkEngineState {
  workerReady: boolean;
  workerDelegate: 'GPU' | 'CPU' | null;
  workerError: string | null;
  cameraActive: boolean;
  cameraError: string | null;
  simulatedMode: boolean;
  fps: number;
  lightingOk: boolean | null;
  lightingBrightness: number | null;
  faceDetected: boolean;
  headPoseOk: boolean;
  faceLostWarning: boolean;
  faceCenter: { x: number; y: number } | null;
  yawDeg: number;
  pitchDeg: number;
  simulatedHeadMoved: boolean;
  rawSignal: number;
  smoothedSignal: number;
  isClosed: boolean;
  closureElapsedMs: number;
  calibration: CalibrationRecord | null;
  calibrationPhase: CalibrationPhase;
  calibrationError: string | null;
  lastBlink: BlinkEvent | null;
  recentBlinks: BlinkEvent[];
}

const CALIBRATION_STORAGE_KEY = 'blinkbridge.calibration.v1';

const DEFAULT_CALIBRATION: CalibrationRecord = {
  openLevel: 0.12,
  closedLevel: 0.62,
  closeThreshold: 0.12 + 0.6 * (0.62 - 0.12),
  reopenThreshold: 0.12 + 0.4 * (0.62 - 0.12),
  separation: 0.5,
  calibratedAt: 0
};

function loadSavedCalibration(): CalibrationRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CalibrationRecord;
    if (typeof parsed.closeThreshold === 'number' && typeof parsed.reopenThreshold === 'number') {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export interface BlinkEngineCallbacks {
  onClosureStart?: () => void;
  onClosureDiscarded?: (reason: 'face_lost' | 'head_turned') => void;
  onBlink?: (blink: BlinkEvent) => void;
}

export function useBlinkEngine(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  callbacks?: BlinkEngineCallbacks
) {
  const savedCal = loadSavedCalibration();
  const [state, setState] = useState<BlinkEngineState>({
    workerReady: false,
    workerDelegate: null,
    workerError: null,
    cameraActive: false,
    cameraError: null,
    simulatedMode: false,
    fps: 0,
    lightingOk: null,
    lightingBrightness: null,
    faceDetected: false,
    headPoseOk: true,
    faceLostWarning: false,
    faceCenter: null,
    yawDeg: 0,
    pitchDeg: 0,
    simulatedHeadMoved: false,
    rawSignal: 0,
    smoothedSignal: 0,
    isClosed: false,
    closureElapsedMs: 0,
    calibration: savedCal,
    calibrationPhase: 'idle',
    calibrationError: null,
    lastBlink: null,
    recentBlinks: []
  });

  const workerRef = useRef<Worker | null>(null);
  const filterRef = useRef(new BlinkSignalFilter());
  const segmenterRef = useRef(new BlinkSegmenter(savedCal ?? DEFAULT_CALIBRATION));
  const classifierRef = useRef(new BlinkClassifier());
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const fpsTimestampsRef = useRef<number[]>([]);
  const faceInvalidSinceRef = useRef<number | null>(null);
  const simulatedRef = useRef(false);
  const simHoldClosedRef = useRef(false);
  const simHeadMoveRef = useRef(false);

  const calPhaseRef = useRef<CalibrationPhase>('idle');
  const openSamplesRef = useRef<number[]>([]);
  const closedSamplesRef = useRef<number[]>([]);
  const callbacksRef = useRef<BlinkEngineCallbacks | undefined>(callbacks);
  callbacksRef.current = callbacks;

  const processSample = useCallback((
    sample: RawEyeSample,
    faceCenter: { x: number; y: number } | null,
    yawDeg = 0,
    pitchDeg = 0
  ) => {
    const now = sample.timestampMs;

    // Track FPS
    const stamps = fpsTimestampsRef.current;
    stamps.push(now);
    while (stamps.length > 0 && now - stamps[0] > 1000) {
      stamps.shift();
    }
    const fps = stamps.length;

    // Face lost / head pose warning after 3 s
    if (!sample.faceDetected || !sample.headPoseOk) {
      if (faceInvalidSinceRef.current === null) {
        faceInvalidSinceRef.current = now;
      }
    } else {
      faceInvalidSinceRef.current = null;
    }
    const faceLostWarning =
      faceInvalidSinceRef.current !== null &&
      now - faceInvalidSinceRef.current >= timings.vision.faceLostWarningMs;

    const smoothed = filterRef.current.push(sample);

    // Collect calibration samples if active
    if (sample.faceDetected && sample.headPoseOk) {
      if (calPhaseRef.current === 'collecting_open') {
        openSamplesRef.current.push(smoothed.smoothed);
      } else if (calPhaseRef.current === 'collecting_closed') {
        closedSamplesRef.current.push(smoothed.smoothed);
      }
    }

    let emittedBlink: BlinkEvent | null = null;
    segmenterRef.current.process(smoothed, {
      onClosureStart: () => {
        callbacksRef.current?.onClosureStart?.();
      },
      onReachLongThreshold: () => {
        playSoftBeep();
      },
      onReachRestThreshold: () => {
        playDoubleBeep();
      },
      onClosureDiscarded: (reason) => {
        callbacksRef.current?.onClosureDiscarded?.(reason);
      },
      onClosureComplete: (closure) => {
        emittedBlink = classifierRef.current.classify(closure);
        callbacksRef.current?.onBlink?.(emittedBlink);
      }
    });

    const active = segmenterRef.current.getActiveClosure(now);

    setState((prev) => ({
      ...prev,
      fps,
      faceDetected: sample.faceDetected,
      headPoseOk: sample.headPoseOk,
      faceLostWarning,
      faceCenter,
      yawDeg,
      pitchDeg,
      simulatedHeadMoved: simHeadMoveRef.current,
      rawSignal: smoothed.rawMean,
      smoothedSignal: smoothed.smoothed,
      isClosed: segmenterRef.current.getIsClosed(),
      closureElapsedMs: active ? active.elapsedMs : 0,
      lastBlink: emittedBlink ?? prev.lastBlink,
      recentBlinks: emittedBlink ? [emittedBlink, ...prev.recentBlinks].slice(0, 12) : prev.recentBlinks
    }));
  }, []);

  // Initialize Web Worker
  useEffect(() => {
    const worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerStatusMessage | WorkerResultMessage>) => {
      const msg = event.data;
      if (msg.type === 'status') {
        setState((prev) => ({
          ...prev,
          workerReady: msg.ready,
          workerDelegate: msg.delegate ?? null,
          workerError: msg.error ?? null
        }));
      } else if (msg.type === 'result') {
        inFlightRef.current = false;
        processSample(
          {
            timestampMs: msg.timestampMs,
            eyeBlinkLeft: msg.eyeBlinkLeft,
            eyeBlinkRight: msg.eyeBlinkRight,
            faceDetected: msg.faceDetected,
            headPoseOk: msg.headPoseOk
          },
          msg.faceCenter,
          msg.yawDeg,
          msg.pitchDeg
        );
      }
    };

    worker.onerror = (err) => {
      setState((prev) => ({
        ...prev,
        workerReady: false,
        workerError: err.message || 'Vision worker crashed'
      }));
    };

    worker.postMessage({ type: 'init' });

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [processSample]);

  // Lighting check canvas (reused)
  const lightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, min: 20 }
        },
        audio: false
      });
      streamRef.current = stream;
      simulatedRef.current = false;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setState((prev) => ({
        ...prev,
        cameraActive: true,
        cameraError: null,
        simulatedMode: false
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        cameraActive: false,
        cameraError: err instanceof Error ? err.message : 'Camera access failed'
      }));
    }
  }, [videoRef]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setState((prev) => ({ ...prev, cameraActive: false }));
  }, []);

  // Frame loop for real camera
  useEffect(() => {
    if (!state.cameraActive || state.simulatedMode) return;

    // Ensure stream is attached if the <video> element remounted across Setup/Patient views
    const currentVideo = videoRef.current;
    if (currentVideo && streamRef.current && currentVideo.srcObject !== streamRef.current) {
      currentVideo.srcObject = streamRef.current;
      void currentVideo.play().catch(() => {});
    }

    let lastLightCheck = 0;
    const minFrameIntervalMs = 1000 / 30;
    let lastSentMs = 0;

    const tick = async () => {
      const video = videoRef.current;
      const worker = workerRef.current;
      const now = performance.now();

      if (video && streamRef.current && video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current;
        void video.play().catch(() => {});
      }

      if (video && worker && video.readyState >= 2 && !inFlightRef.current && now - lastSentMs >= minFrameIntervalMs) {
        lastSentMs = now;
        inFlightRef.current = true;

        // Periodic lighting check every 1 s
        if (now - lastLightCheck > 1000) {
          lastLightCheck = now;
          if (!lightCanvasRef.current) {
            lightCanvasRef.current = document.createElement('canvas');
            lightCanvasRef.current.width = 64;
            lightCanvasRef.current.height = 48;
          }
          const ctx = lightCanvasRef.current.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, 64, 48);
            const data = ctx.getImageData(0, 0, 64, 48).data;
            let sum = 0;
            for (let i = 0; i < data.length; i += 4) {
              sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
            }
            const avg = sum / (data.length / 4);
            setState((prev) => ({
              ...prev,
              lightingBrightness: Math.round(avg),
              lightingOk: avg >= 45 && avg <= 235
            }));
          }
        }

        try {
          const bitmap = await createImageBitmap(video);
          worker.postMessage({ type: 'frame', bitmap, timestampMs: now }, [bitmap]);
        } catch {
          inFlightRef.current = false;
        }
      }

      rafRef.current = requestAnimationFrame(() => {
        void tick();
      });
    };

    rafRef.current = requestAnimationFrame(() => {
      void tick();
    });

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [state.cameraActive, state.simulatedMode, videoRef]);

  // Simulated mode frame generator (explicitly labelled SIMULATED in UI)
  useEffect(() => {
    if (!state.simulatedMode) return;
    const interval = window.setInterval(() => {
      const closed = simHoldClosedRef.current;
      const noise = (Math.random() - 0.5) * 0.04;
      const val = Math.min(1, Math.max(0, (closed ? 0.85 : 0.1) + noise));
      processSample(
        {
          timestampMs: performance.now(),
          eyeBlinkLeft: val,
          eyeBlinkRight: val,
          faceDetected: true,
          headPoseOk: true
        },
        { x: 0.5, y: 0.5 }
      );
    }, 40); // 25 fps
    return () => window.clearInterval(interval);
  }, [state.simulatedMode, processSample]);

  const enableSimulatedMode = useCallback((enabled: boolean) => {
    simulatedRef.current = enabled;
    if (enabled) {
      stopCamera();
      setState((prev) => ({
        ...prev,
        simulatedMode: true,
        lightingOk: true,
        lightingBrightness: 140
      }));
    } else {
      setState((prev) => ({ ...prev, simulatedMode: false }));
    }
  }, [stopCamera]);

  const setSimulatedClosed = useCallback((closed: boolean) => {
    simHoldClosedRef.current = closed;
  }, []);

  const setSimulatedHeadMove = useCallback((moved: boolean) => {
    simHeadMoveRef.current = moved;
  }, []);

  const runCalibration = useCallback(async (): Promise<CalibrationResult | null> => {
    openSamplesRef.current = [];
    closedSamplesRef.current = [];
    calPhaseRef.current = 'collecting_open';
    setState((prev) => ({ ...prev, calibrationPhase: 'collecting_open', calibrationError: null }));

    await new Promise((r) => setTimeout(r, timings.calibration.openSampleMs));

    calPhaseRef.current = 'collecting_closed';
    setState((prev) => ({ ...prev, calibrationPhase: 'collecting_closed' }));

    await new Promise((r) => setTimeout(r, timings.calibration.closedSampleMs));

    calPhaseRef.current = 'idle';
    const result = computeCalibration(openSamplesRef.current, closedSamplesRef.current);

    if (result.ok) {
      segmenterRef.current.setCalibration(result.record);
      try {
        window.localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(result.record));
      } catch {
        // ignore
      }
      calPhaseRef.current = 'done';
      setState((prev) => ({
        ...prev,
        calibration: result.record,
        calibrationPhase: 'done',
        calibrationError: null
      }));
    } else {
      calPhaseRef.current = 'failed';
      setState((prev) => ({
        ...prev,
        calibrationPhase: 'failed',
        calibrationError: result.reason
      }));
    }

    return result;
  }, []);

  return {
    state,
    startCamera,
    stopCamera,
    enableSimulatedMode,
    setSimulatedClosed,
    setSimulatedHeadMove,
    runCalibration
  };
}

