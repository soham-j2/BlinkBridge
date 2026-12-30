import { describe, expect, it } from 'vitest';
import { WatchActivityDetector } from './watchDetector';

describe('WatchActivityDetector', () => {
  it('detects eyes staying open for 3 s, ignoring shorter intervals', () => {
    const detector = new WatchActivityDetector();

    // Eyes open from t=0 to t=2900ms -> not yet 3s
    for (let t = 0; t <= 2900; t += 500) {
      const res = detector.update({
        timestampMs: t,
        faceDetected: true,
        isClosed: false,
        yawDeg: 0,
        pitchDeg: 0,
        faceCenter: { x: 0.5, y: 0.5 }
      });
      expect(res.activityDetected).toBe(false);
    }

    // At t=3000ms -> triggers eyes_open_3s
    const triggered = detector.update({
      timestampMs: 3000,
      faceDetected: true,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    expect(triggered.activityDetected).toBe(true);
    expect(triggered.reason).toBe('eyes_open_3s');
  });

  it('detects head movement held for 1 s and ignores brief movement < 1 s', () => {
    const detector = new WatchActivityDetector();

    // Baseline frame (eyes closed so eyes_open_3s does not fire)
    detector.update({
      timestampMs: 0,
      faceDetected: true,
      isClosed: true,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });

    // Brief head movement for 600ms -> should not fire
    const brief = detector.update({
      timestampMs: 600,
      faceDetected: true,
      isClosed: true,
      yawDeg: 14,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    expect(brief.activityDetected).toBe(false);

    // Return to steady
    detector.update({
      timestampMs: 800,
      faceDetected: true,
      isClosed: true,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });

    // Sustained head movement from 1000ms to 2000ms
    detector.update({
      timestampMs: 1000,
      faceDetected: true,
      isClosed: true,
      yawDeg: 15,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    const sustained = detector.update({
      timestampMs: 2000,
      faceDetected: true,
      isClosed: true,
      yawDeg: 16,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    expect(sustained.activityDetected).toBe(true);
    expect(sustained.reason).toBe('head_movement_1s');
  });

  it('enforces 2-minute cooldown between alerts and reports camera lost', () => {
    const detector = new WatchActivityDetector();

    // Trigger at t=3000ms
    detector.update({
      timestampMs: 0,
      faceDetected: true,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    const first = detector.update({
      timestampMs: 3000,
      faceDetected: true,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    expect(first.activityDetected).toBe(true);

    // Another 3s open at t=60000ms (within 2 minutes) must NOT fire
    detector.update({
      timestampMs: 56000,
      faceDetected: true,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    const withinCooldown = detector.update({
      timestampMs: 60000,
      faceDetected: true,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    expect(withinCooldown.activityDetected).toBe(false);

    // Camera lost resets and flags cameraLost=true
    const lost = detector.update({
      timestampMs: 61000,
      faceDetected: false,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: null
    });
    expect(lost.cameraLost).toBe(true);

    // After 2 minutes (t=124000ms) -> can alert again
    detector.update({
      timestampMs: 120500,
      faceDetected: true,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    const afterCooldown = detector.update({
      timestampMs: 124000,
      faceDetected: true,
      isClosed: false,
      yawDeg: 0,
      pitchDeg: 0,
      faceCenter: { x: 0.5, y: 0.5 }
    });
    expect(afterCooldown.activityDetected).toBe(true);
  });
});
