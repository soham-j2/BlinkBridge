import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';
import { timings } from '@blinkbridge/shared';

export interface WorkerFrameMessage {
  type: 'frame';
  bitmap: ImageBitmap;
  timestampMs: number;
}

export interface WorkerInitMessage {
  type: 'init';
}

export type WorkerInMessage = WorkerInitMessage | WorkerFrameMessage;

export interface WorkerResultMessage {
  type: 'result';
  timestampMs: number;
  faceDetected: boolean;
  headPoseOk: boolean;
  yawDeg: number;
  pitchDeg: number;
  eyeBlinkLeft: number;
  eyeBlinkRight: number;
  faceCenter: { x: number; y: number } | null;
}

export interface WorkerStatusMessage {
  type: 'status';
  ready: boolean;
  delegate?: 'GPU' | 'CPU';
  error?: string;
}

let landmarker: FaceLandmarker | null = null;
let lastVideoTs = -1;

function extractHeadPoseDeg(matrixData: Float32Array | number[]): { yawDeg: number; pitchDeg: number } {
  // 4x4 transformation matrix (column-major in MediaPipe)
  const r02 = matrixData[8] ?? 0;
  const r12 = matrixData[9] ?? 0;
  const r22 = matrixData[10] ?? 1;
  const r10 = matrixData[4] ?? 0;
  const r11 = matrixData[5] ?? 1;

  const yawRad = Math.atan2(r02, r22);
  const pitchRad = Math.atan2(-r12, Math.hypot(r10, r11));
  return {
    yawDeg: (yawRad * 180) / Math.PI,
    pitchDeg: (pitchRad * 180) / Math.PI
  };
}

let cachedWasmFactory: unknown = null;

async function ensureWasmFactoryInModuleWorker(wasmLoaderPath: string): Promise<void> {
  const g = self as unknown as { ModuleFactory?: unknown };
  if (cachedWasmFactory) {
    g.ModuleFactory = cachedWasmFactory;
    return;
  }

  const res = await fetch(wasmLoaderPath);
  if (!res.ok) {
    throw new Error(`Failed to fetch WASM loader (${res.status}): ${wasmLoaderPath}`);
  }
  const code = await res.text();
  // Emscripten -sMODULARIZE defines `var ModuleFactory = ...`
  const factory = new Function(`${code}\nreturn ModuleFactory;`)();
  if (!factory) {
    throw new Error('ModuleFactory not found in WASM loader');
  }
  cachedWasmFactory = factory;
  g.ModuleFactory = factory;
}

async function initLandmarker(): Promise<void> {
  try {
    const base = import.meta.env.BASE_URL || '/';
    const wasmRoot = `${base}mediapipe/wasm`.replace(/\/+/g, '/');
    const modelPath = `${base}mediapipe/models/face_landmarker.task`.replace(/\/+/g, '/');
    const vision = await FilesetResolver.forVisionTasks(wasmRoot);
    const wasmLoaderPath = vision.wasmLoaderPath;
    if (wasmLoaderPath) {
      await ensureWasmFactoryInModuleWorker(wasmLoaderPath);
      vision.wasmLoaderPath = '';
    }
    try {
      landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelPath,
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        minFaceDetectionConfidence: 0.4,
        minFacePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true
      });
      self.postMessage({ type: 'status', ready: true, delegate: 'GPU' } satisfies WorkerStatusMessage);
    } catch {
      // MediaPipe clears self.ModuleFactory after the first attempt, so restore it before CPU fallback
      if (wasmLoaderPath) {
        await ensureWasmFactoryInModuleWorker(wasmLoaderPath);
      }
      landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelPath,
          delegate: 'CPU'
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        minFaceDetectionConfidence: 0.4,
        minFacePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true
      });
      self.postMessage({ type: 'status', ready: true, delegate: 'CPU' } satisfies WorkerStatusMessage);
    }
  } catch (err) {
    self.postMessage({
      type: 'status',
      ready: false,
      error: err instanceof Error ? err.message : 'Failed to initialize FaceLandmarker'
    } satisfies WorkerStatusMessage);
  }
}

self.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    await initLandmarker();
    return;
  }

  if (msg.type === 'frame') {
    const { bitmap, timestampMs } = msg;
    try {
      if (!landmarker) {
        bitmap.close();
        return;
      }

      const monotonicTs = Math.max(lastVideoTs + 1, Math.round(timestampMs));
      lastVideoTs = monotonicTs;

      const result = landmarker.detectForVideo(bitmap, monotonicTs);
      bitmap.close();

      const blendshapes = result.faceBlendshapes?.[0]?.categories;
      const landmarks = result.faceLandmarks?.[0];
      const matrix = result.facialTransformationMatrixes?.[0]?.data;

      if (!blendshapes || !landmarks || landmarks.length === 0) {
        self.postMessage({
          type: 'result',
          timestampMs,
          faceDetected: false,
          headPoseOk: false,
          yawDeg: 0,
          pitchDeg: 0,
          eyeBlinkLeft: 0,
          eyeBlinkRight: 0,
          faceCenter: null
        } satisfies WorkerResultMessage);
        return;
      }

      let eyeBlinkLeft = 0;
      let eyeBlinkRight = 0;
      for (const cat of blendshapes) {
        if (cat.categoryName === 'eyeBlinkLeft') eyeBlinkLeft = cat.score;
        else if (cat.categoryName === 'eyeBlinkRight') eyeBlinkRight = cat.score;
      }

      const { yawDeg, pitchDeg } = matrix
        ? extractHeadPoseDeg(matrix)
        : { yawDeg: 0, pitchDeg: 0 };

      const headPoseOk =
        Math.abs(yawDeg) <= timings.vision.maxHeadYawDeg &&
        Math.abs(pitchDeg) <= timings.vision.maxHeadPitchDeg;

      // Nose tip (landmark 1) gives a stable face center in [0, 1]
      const nose = landmarks[1] ?? landmarks[0];

      self.postMessage({
        type: 'result',
        timestampMs,
        faceDetected: true,
        headPoseOk,
        yawDeg,
        pitchDeg,
        eyeBlinkLeft,
        eyeBlinkRight,
        faceCenter: { x: nose.x, y: nose.y }
      } satisfies WorkerResultMessage);
    } catch {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
  }
};

