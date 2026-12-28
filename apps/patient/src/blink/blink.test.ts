import { describe, expect, it, vi } from 'vitest';
import {
  BlinkClassifier,
  BlinkSegmenter,
  BlinkSignalFilter,
  computeCalibration,
  median3
} from './index';

describe('BlinkSignalFilter & median3', () => {
  it('computes median of 3 values', () => {
    expect(median3(0.1, 0.9, 0.2)).toBe(0.2);
    expect(median3(0.8, 0.3, 0.5)).toBe(0.5);
  });

  it('smooths single-frame spikes using 3-frame median', () => {
    const filter = new BlinkSignalFilter(3);
    const s1 = filter.push({ timestampMs: 0, eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1, faceDetected: true, headPoseOk: true });
    const s2 = filter.push({ timestampMs: 33, eyeBlinkLeft: 0.95, eyeBlinkRight: 0.95, faceDetected: true, headPoseOk: true });
    const s3 = filter.push({ timestampMs: 66, eyeBlinkLeft: 0.12, eyeBlinkRight: 0.12, faceDetected: true, headPoseOk: true });

    expect(s1.smoothed).toBeCloseTo(0.1);
    expect(s2.smoothed).toBeCloseTo(0.525);
    expect(s3.smoothed).toBeCloseTo(0.12);
  });
});

describe('computeCalibration', () => {
  it('calculates hysteresis thresholds when separation >= 0.2', () => {
    const res = computeCalibration(
      [0.1, 0.12, 0.11, 0.09, 0.1],
      [0.8, 0.82, 0.79, 0.81, 0.8],
      1234
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.record.openLevel).toBeCloseTo(0.1);
      expect(res.record.closedLevel).toBeCloseTo(0.8);
      expect(res.record.separation).toBeCloseTo(0.7);
      expect(res.record.closeThreshold).toBeCloseTo(0.1 + 0.6 * 0.7);
      expect(res.record.reopenThreshold).toBeCloseTo(0.1 + 0.4 * 0.7);
      expect(res.record.calibratedAt).toBe(1234);
    }
  });

  it('rejects calibration when separation < 0.2', () => {
    const res = computeCalibration(
      [0.3, 0.31, 0.29, 0.3, 0.3],
      [0.42, 0.43, 0.41, 0.42, 0.42]
    );
    expect(res.ok).toBe(false);
  });
});

describe('BlinkSegmenter & BlinkClassifier', () => {
  const cal = {
    openLevel: 0.1,
    closedLevel: 0.8,
    closeThreshold: 0.52,
    reopenThreshold: 0.38,
    separation: 0.7,
    calibratedAt: 0
  };

  function sample(ts: number, val: number, faceDetected = true, headPoseOk = true) {
    return {
      timestampMs: ts,
      rawMean: val,
      smoothed: val,
      leftRightDiff: 0.02,
      faceDetected,
      headPoseOk
    };
  }

  it('segments a long blink, fires 700ms callback once, and classifies LONG', () => {
    const seg = new BlinkSegmenter(cal);
    const clf = new BlinkClassifier();
    const onReachLong = vi.fn();

    seg.process(sample(0, 0.1), { onReachLongThreshold: onReachLong });
    seg.process(sample(100, 0.6), { onReachLongThreshold: onReachLong }); // close
    seg.process(sample(500, 0.85), { onReachLongThreshold: onReachLong });
    expect(onReachLong).not.toHaveBeenCalled();

    seg.process(sample(800, 0.82), { onReachLongThreshold: onReachLong }); // >= 700ms
    expect(onReachLong).toHaveBeenCalledTimes(1);

    const closed = seg.process(sample(1100, 0.2), { onReachLongThreshold: onReachLong }); // reopen
    expect(closed).not.toBeNull();
    expect(closed!.features.durationMs).toBe(1000);
    expect(closed!.features.peak).toBeCloseTo(0.85);

    const classified = clf.classify(closed!);
    expect(classified.classification).toBe('LONG');
  });

  it('discards active closure if face is lost or head turns', () => {
    const seg = new BlinkSegmenter(cal);
    const onDiscarded = vi.fn();

    seg.process(sample(100, 0.6), { onClosureDiscarded: onDiscarded });
    expect(seg.getIsClosed()).toBe(true);

    seg.process(sample(300, 0.6, false, true), { onClosureDiscarded: onDiscarded });
    expect(seg.getIsClosed()).toBe(false);
    expect(onDiscarded).toHaveBeenCalledWith('face_lost');
  });

  it('classifies NATURAL (<700ms), REST_LONG (3000-5000ms), VERY_LONG (>5000ms), and DOUBLE_LONG (<2000ms gap)', () => {
    const clf = new BlinkClassifier();

    const nat = clf.classify({
      startedAt: 0,
      endedAt: 250,
      features: { durationMs: 250, closingSpeed: 2, reopeningSpeed: 2, peak: 0.8, leftRightDiff: 0.01, gapSinceLastMs: null }
    });
    expect(nat.classification).toBe('NATURAL');

    const long1 = clf.classify({
      startedAt: 1000,
      endedAt: 1900,
      features: { durationMs: 900, closingSpeed: 2, reopeningSpeed: 2, peak: 0.8, leftRightDiff: 0.01, gapSinceLastMs: 750 }
    });
    expect(long1.classification).toBe('LONG');

    const long2 = clf.classify({
      startedAt: 2500,
      endedAt: 3400,
      features: { durationMs: 900, closingSpeed: 2, reopeningSpeed: 2, peak: 0.8, leftRightDiff: 0.01, gapSinceLastMs: 600 }
    });
    expect(long2.classification).toBe('DOUBLE_LONG');

    const restLong = clf.classify({
      startedAt: 4000,
      endedAt: 7500,
      features: { durationMs: 3500, closingSpeed: 2, reopeningSpeed: 2, peak: 0.8, leftRightDiff: 0.01, gapSinceLastMs: 600 }
    });
    expect(restLong.classification).toBe('REST_LONG');

    const veryLong = clf.classify({
      startedAt: 9000,
      endedAt: 14500,
      features: { durationMs: 5500, closingSpeed: 2, reopeningSpeed: 2, peak: 0.8, leftRightDiff: 0.01, gapSinceLastMs: 1500 }
    });
    expect(veryLong.classification).toBe('VERY_LONG');
  });

  it('classifies 3 fast natural blinks (<=1100ms gap) as TRIPLE_QUICK and fires rest threshold at 3000ms', () => {
    const clf = new BlinkClassifier();
    const baseFeatures = { durationMs: 200, closingSpeed: 2, reopeningSpeed: 2, peak: 0.8, leftRightDiff: 0.01, gapSinceLastMs: 120 };

    // 3 fast blinks -> TRIPLE_QUICK
    expect(clf.classify({ startedAt: 1000, endedAt: 1200, features: baseFeatures }).classification).toBe('NATURAL');
    expect(clf.classify({ startedAt: 1600, endedAt: 1800, features: baseFeatures }).classification).toBe('NATURAL');
    expect(clf.classify({ startedAt: 2200, endedAt: 2400, features: baseFeatures }).classification).toBe('TRIPLE_QUICK');

    // Slow gaps (> 1100ms) remain NATURAL
    for (let i = 0; i < 4; i++) {
      const t = 4000 + i * 1500;
      expect(clf.classify({ startedAt: t, endedAt: t + 200, features: baseFeatures }).classification).toBe('NATURAL');
    }

    const seg = new BlinkSegmenter(cal);
    const onReachRest = vi.fn();
    seg.process(sample(0, 0.1), { onReachRestThreshold: onReachRest });
    seg.process(sample(100, 0.7), { onReachRestThreshold: onReachRest });
    seg.process(sample(2900, 0.8), { onReachRestThreshold: onReachRest });
    expect(onReachRest).not.toHaveBeenCalled();
    seg.process(sample(3150, 0.8), { onReachRestThreshold: onReachRest });
    expect(onReachRest).toHaveBeenCalledTimes(1);
  });
});

