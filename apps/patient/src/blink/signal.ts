import { timings } from '@blinkbridge/shared';

export interface RawEyeSample {
  timestampMs: number;
  eyeBlinkLeft: number;
  eyeBlinkRight: number;
  faceDetected: boolean;
  headPoseOk: boolean;
}

export interface SmoothedEyeSample {
  timestampMs: number;
  rawMean: number;
  smoothed: number;
  leftRightDiff: number;
  faceDetected: boolean;
  headPoseOk: boolean;
}

/**
 * Computes the median of 3 numbers without mutating the input.
 */
export function median3(a: number, b: number, c: number): number {
  if ((a <= b && b <= c) || (c <= b && b <= a)) return b;
  if ((b <= a && a <= c) || (c <= a && a <= b)) return a;
  return c;
}

/**
 * Stateful 3-frame median filter for eye closure signal c = mean(eyeBlinkLeft, eyeBlinkRight).
 */
export class BlinkSignalFilter {
  private window: number[] = [];
  private readonly windowSize: number;

  constructor(windowSize = timings.vision.medianFilterWindow) {
    this.windowSize = windowSize;
  }

  reset(): void {
    this.window = [];
  }

  push(sample: RawEyeSample): SmoothedEyeSample {
    const rawMean = (sample.eyeBlinkLeft + sample.eyeBlinkRight) / 2;
    const leftRightDiff = Math.abs(sample.eyeBlinkLeft - sample.eyeBlinkRight);

    if (!sample.faceDetected || !sample.headPoseOk) {
      this.reset();
      return {
        timestampMs: sample.timestampMs,
        rawMean,
        smoothed: rawMean,
        leftRightDiff,
        faceDetected: sample.faceDetected,
        headPoseOk: sample.headPoseOk
      };
    }

    this.window.push(rawMean);
    if (this.window.length > this.windowSize) {
      this.window.shift();
    }

    let smoothed = rawMean;
    if (this.window.length === 3) {
      smoothed = median3(this.window[0], this.window[1], this.window[2]);
    } else if (this.window.length === 2) {
      smoothed = (this.window[0] + this.window[1]) / 2;
    }

    return {
      timestampMs: sample.timestampMs,
      rawMean,
      smoothed,
      leftRightDiff,
      faceDetected: sample.faceDetected,
      headPoseOk: sample.headPoseOk
    };
  }
}

