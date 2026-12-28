import { timings, type CalibrationRecord } from '@blinkbridge/shared';

export type CalibrationResult =
  | { ok: true; record: CalibrationRecord }
  | { ok: false; reason: string; separation: number; openLevel: number; closedLevel: number };

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Computes open level (o), closed level (h), and hysteresis thresholds from calibration samples.
 * Rejects calibration if h - o < minSeparation (default 0.2).
 */
export function computeCalibration(
  openSamples: number[],
  closedSamples: number[],
  nowMs = Date.now()
): CalibrationResult {
  if (openSamples.length < 5 || closedSamples.length < 5) {
    return {
      ok: false,
      reason: 'Not enough valid face frames collected during calibration.',
      separation: 0,
      openLevel: 0,
      closedLevel: 0
    };
  }

  const openLevel = computeMedian(openSamples);
  const closedLevel = computeMedian(closedSamples);
  const separation = closedLevel - openLevel;

  if (separation < timings.calibration.minSeparation) {
    return {
      ok: false,
      reason: `Eye open/closed separation (${separation.toFixed(2)}) is below ${timings.calibration.minSeparation}. Check lighting and camera angle.`,
      separation,
      openLevel,
      closedLevel
    };
  }

  const closeThreshold = openLevel + timings.calibration.closeThresholdRatio * separation;
  const reopenThreshold = openLevel + timings.calibration.reopenThresholdRatio * separation;

  return {
    ok: true,
    record: {
      openLevel,
      closedLevel,
      closeThreshold,
      reopenThreshold,
      separation,
      calibratedAt: nowMs
    }
  };
}

