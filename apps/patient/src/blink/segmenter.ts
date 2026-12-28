import { timings, type BlinkFeatures, type CalibrationRecord } from '@blinkbridge/shared';
import type { SmoothedEyeSample } from './signal';

export interface ActiveClosureInfo {
  startedAt: number;
  elapsedMs: number;
  reachedLongThreshold: boolean;
  exceededVeryLong: boolean;
}

export interface SegmentedClosure {
  startedAt: number;
  endedAt: number;
  features: BlinkFeatures;
}

export interface SegmenterCallbacks {
  onClosureStart?: (startedAt: number) => void;
  onReachLongThreshold?: (startedAt: number, elapsedMs: number) => void;
  onReachRestThreshold?: (startedAt: number, elapsedMs: number) => void;
  onClosureComplete?: (closure: SegmentedClosure) => void;
  onClosureDiscarded?: (reason: 'face_lost' | 'head_turned') => void;
}

/**
 * Hysteresis-based blink segmenter.
 * Tracks open/closed state, discards closures on face loss or head turn,
 * and computes duration, closing/reopening speeds, peak, L/R diff, and gap.
 */
export class BlinkSegmenter {
  private calibration: CalibrationRecord;
  private isClosed = false;
  private closureStartMs = 0;
  private peakValue = 0;
  private peakAtMs = 0;
  private startValue = 0;
  private maxLeftRightDiff = 0;
  private reachedLongNotified = false;
  private reachedRestNotified = false;
  private lastClosureEndMs: number | null = null;
  private lastSample: SmoothedEyeSample | null = null;

  constructor(calibration: CalibrationRecord) {
    this.calibration = calibration;
  }

  setCalibration(calibration: CalibrationRecord): void {
    this.calibration = calibration;
    this.resetClosure();
  }

  getIsClosed(): boolean {
    return this.isClosed;
  }

  getActiveClosure(nowMs: number): ActiveClosureInfo | null {
    if (!this.isClosed) return null;
    const elapsedMs = Math.max(0, nowMs - this.closureStartMs);
    return {
      startedAt: this.closureStartMs,
      elapsedMs,
      reachedLongThreshold: elapsedMs >= timings.blink.longMinMs,
      exceededVeryLong: elapsedMs > timings.blink.veryLongMinMs
    };
  }

  resetClosure(): void {
    this.isClosed = false;
    this.closureStartMs = 0;
    this.peakValue = 0;
    this.peakAtMs = 0;
    this.startValue = 0;
    this.maxLeftRightDiff = 0;
    this.reachedLongNotified = false;
    this.reachedRestNotified = false;
  }

  process(sample: SmoothedEyeSample, callbacks?: SegmenterCallbacks): SegmentedClosure | null {
    if (!sample.faceDetected || !sample.headPoseOk) {
      if (this.isClosed) {
        this.resetClosure();
        callbacks?.onClosureDiscarded?.(!sample.faceDetected ? 'face_lost' : 'head_turned');
      }
      this.lastSample = sample;
      return null;
    }

    const { smoothed, timestampMs, leftRightDiff } = sample;

    if (!this.isClosed) {
      if (smoothed >= this.calibration.closeThreshold) {
        this.isClosed = true;
        this.closureStartMs = timestampMs;
        this.startValue = this.lastSample?.smoothed ?? this.calibration.reopenThreshold;
        this.peakValue = smoothed;
        this.peakAtMs = timestampMs;
        this.maxLeftRightDiff = leftRightDiff;
        this.reachedLongNotified = false;
        this.reachedRestNotified = false;
        callbacks?.onClosureStart?.(timestampMs);
      }
      this.lastSample = sample;
      return null;
    }

    // Currently closed
    if (smoothed > this.peakValue) {
      this.peakValue = smoothed;
      this.peakAtMs = timestampMs;
    }
    if (leftRightDiff > this.maxLeftRightDiff) {
      this.maxLeftRightDiff = leftRightDiff;
    }

    const elapsedMs = timestampMs - this.closureStartMs;
    if (!this.reachedLongNotified && elapsedMs >= timings.blink.beepAtMs) {
      this.reachedLongNotified = true;
      callbacks?.onReachLongThreshold?.(this.closureStartMs, elapsedMs);
    }
    if (!this.reachedRestNotified && elapsedMs >= timings.blink.restBeepAtMs) {
      this.reachedRestNotified = true;
      callbacks?.onReachRestThreshold?.(this.closureStartMs, elapsedMs);
    }

    if (smoothed <= this.calibration.reopenThreshold) {
      const endedAt = timestampMs;
      const durationMs = Math.max(1, endedAt - this.closureStartMs);
      const closeTimeSec = Math.max(0.001, (this.peakAtMs - this.closureStartMs) / 1000);
      const reopenTimeSec = Math.max(0.001, (endedAt - this.peakAtMs) / 1000);

      const closingSpeed = Math.max(0, this.peakValue - this.startValue) / closeTimeSec;
      const reopeningSpeed = Math.max(0, this.peakValue - smoothed) / reopenTimeSec;
      const gapSinceLastMs =
        this.lastClosureEndMs !== null ? Math.max(0, this.closureStartMs - this.lastClosureEndMs) : null;

      const segmented: SegmentedClosure = {
        startedAt: this.closureStartMs,
        endedAt,
        features: {
          durationMs,
          closingSpeed,
          reopeningSpeed,
          peak: this.peakValue,
          leftRightDiff: this.maxLeftRightDiff,
          gapSinceLastMs
        }
      };

      this.lastClosureEndMs = endedAt;
      this.resetClosure();
      this.lastSample = sample;
      callbacks?.onClosureComplete?.(segmented);
      return segmented;
    }

    this.lastSample = sample;
    return null;
  }
}

