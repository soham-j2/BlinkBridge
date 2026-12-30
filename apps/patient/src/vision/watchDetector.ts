import { timings } from '@blinkbridge/shared';

export interface WatchFrameInput {
  timestampMs: number;
  faceDetected: boolean;
  isClosed: boolean;
  yawDeg: number;
  pitchDeg: number;
  faceCenter: { x: number; y: number } | null;
  simulatedHeadMoved?: boolean;
}

export type WatchDetectionReason = 'eyes_open_3s' | 'head_movement_1s';

export interface WatchStepOutput {
  activityDetected: boolean;
  reason: WatchDetectionReason | null;
  cameraLost: boolean;
  eyesOpenElapsedMs: number;
  headMoveElapsedMs: number;
}

/**
 * Tracks a single face in Watch Mode for:
 * - Eyes staying open continuously for 3 s (3000 ms)
 * - Head movement held for 1 s (1000 ms)
 * Enforces a 2-minute (120000 ms) cooldown between activity alerts.
 */
export class WatchActivityDetector {
  private eyesOpenSinceMs: number | null = null;
  private headMoveSinceMs: number | null = null;
  private anchorYawDeg: number | null = null;
  private anchorPitchDeg: number | null = null;
  private anchorCenter: { x: number; y: number } | null = null;
  private lastAlertAtMs: number | null = null;

  reset(): void {
    this.eyesOpenSinceMs = null;
    this.headMoveSinceMs = null;
    this.anchorYawDeg = null;
    this.anchorPitchDeg = null;
    this.anchorCenter = null;
  }

  resetAll(): void {
    this.reset();
    this.lastAlertAtMs = null;
  }

  update(input: WatchFrameInput): WatchStepOutput {
    const {
      timestampMs,
      faceDetected,
      isClosed,
      yawDeg,
      pitchDeg,
      faceCenter,
      simulatedHeadMoved
    } = input;

    if (!faceDetected) {
      this.reset();
      return {
        activityDetected: false,
        reason: null,
        cameraLost: true,
        eyesOpenElapsedMs: 0,
        headMoveElapsedMs: 0
      };
    }

    // 1. Eyes staying open for 3 s
    let eyesOpenElapsedMs = 0;
    if (!isClosed) {
      if (this.eyesOpenSinceMs === null) {
        this.eyesOpenSinceMs = timestampMs;
      }
      eyesOpenElapsedMs = Math.max(0, timestampMs - this.eyesOpenSinceMs);
    } else {
      this.eyesOpenSinceMs = null;
    }

    // 2. Head movement held for 1 s relative to baseline anchor
    if (this.anchorYawDeg === null || this.anchorPitchDeg === null) {
      this.anchorYawDeg = yawDeg;
      this.anchorPitchDeg = pitchDeg;
      this.anchorCenter = faceCenter;
    }

    const yawDelta = Math.abs(yawDeg - (this.anchorYawDeg ?? yawDeg));
    const pitchDelta = Math.abs(pitchDeg - (this.anchorPitchDeg ?? pitchDeg));
    const centerDelta =
      faceCenter && this.anchorCenter
        ? Math.hypot(faceCenter.x - this.anchorCenter.x, faceCenter.y - this.anchorCenter.y)
        : 0;

    const headMoved =
      Boolean(simulatedHeadMoved) ||
      yawDelta >= timings.watchMode.headMoveYawDeltaDeg ||
      pitchDelta >= timings.watchMode.headMovePitchDeltaDeg ||
      centerDelta >= timings.watchMode.headMoveCenterDelta;

    let headMoveElapsedMs = 0;
    if (headMoved) {
      if (this.headMoveSinceMs === null) {
        this.headMoveSinceMs = timestampMs;
      }
      headMoveElapsedMs = Math.max(0, timestampMs - this.headMoveSinceMs);
    } else {
      this.headMoveSinceMs = null;
      // Gently adapt baseline when head is steady
      this.anchorYawDeg = this.anchorYawDeg * 0.9 + yawDeg * 0.1;
      this.anchorPitchDeg = this.anchorPitchDeg * 0.9 + pitchDeg * 0.1;
      if (faceCenter && this.anchorCenter) {
        this.anchorCenter = {
          x: this.anchorCenter.x * 0.9 + faceCenter.x * 0.1,
          y: this.anchorCenter.y * 0.9 + faceCenter.y * 0.1
        };
      }
    }

    let reason: WatchDetectionReason | null = null;
    if (eyesOpenElapsedMs >= timings.watchMode.eyesOpenMs) {
      reason = 'eyes_open_3s';
    } else if (headMoveElapsedMs >= timings.watchMode.headMoveHoldMs) {
      reason = 'head_movement_1s';
    }

    const cooldownElapsed =
      this.lastAlertAtMs === null ||
      timestampMs - this.lastAlertAtMs >= timings.watchMode.alertCooldownMs;

    if (reason && cooldownElapsed) {
      this.lastAlertAtMs = timestampMs;
      // Reset sustained timers after firing so next alert requires fresh activity after cooldown
      this.eyesOpenSinceMs = null;
      this.headMoveSinceMs = null;
      this.anchorYawDeg = yawDeg;
      this.anchorPitchDeg = pitchDeg;
      this.anchorCenter = faceCenter;
      return {
        activityDetected: true,
        reason,
        cameraLost: false,
        eyesOpenElapsedMs,
        headMoveElapsedMs
      };
    }

    return {
      activityDetected: false,
      reason: null,
      cameraLost: false,
      eyesOpenElapsedMs,
      headMoveElapsedMs
    };
  }
}

