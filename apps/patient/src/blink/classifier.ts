import { timings, type BlinkClass, type BlinkEvent } from '@blinkbridge/shared';
import type { SegmentedClosure } from './segmenter';

/**
 * Classifies segmented closures:
 * - Natural: < 700 ms (ignored, unless 3 fast blinks in succession -> TRIPLE_QUICK)
 * - Long (intentional): 700 to < 3000 ms
 * - Double long (wake): two LONG blinks with gap < 2000 ms
 * - Rest long: 3000 to 5000 ms (also returns to RESTING)
 * - Triple quick (rest): 3 fast blinks (< 700 ms) with gaps <= 600 ms
 * - Very long: > 5000 ms (ignored, never triggers an action)
 */
export class BlinkClassifier {
  private lastLongEndedAt: number | null = null;
  private recentQuickEnds: number[] = [];
  private counter = 0;

  reset(): void {
    this.lastLongEndedAt = null;
    this.recentQuickEnds = [];
  }

  classify(closure: SegmentedClosure): BlinkEvent {
    const { durationMs } = closure.features;
    let classification: BlinkClass;

    if (durationMs < timings.blink.naturalMaxMs) {
      const prevEnd =
        this.recentQuickEnds.length > 0
          ? this.recentQuickEnds[this.recentQuickEnds.length - 1]
          : null;

      if (prevEnd !== null && closure.startedAt - prevEnd <= timings.blink.tripleQuickMaxGapMs) {
        this.recentQuickEnds.push(closure.endedAt);
      } else {
        this.recentQuickEnds = [closure.endedAt];
      }

      if (this.recentQuickEnds.length >= 3) {
        classification = 'TRIPLE_QUICK';
        this.recentQuickEnds = [];
        this.lastLongEndedAt = null;
      } else {
        classification = 'NATURAL';
      }
    } else if (durationMs > timings.blink.restMaxMs) {
      classification = 'VERY_LONG';
      this.lastLongEndedAt = null;
      this.recentQuickEnds = [];
    } else if (durationMs >= timings.blink.restMinMs) {
      classification = 'REST_LONG';
      this.lastLongEndedAt = null;
      this.recentQuickEnds = [];
    } else {
      this.recentQuickEnds = [];
      const gapFromLastLong =
        this.lastLongEndedAt !== null ? closure.startedAt - this.lastLongEndedAt : null;

      if (gapFromLastLong !== null && gapFromLastLong < timings.blink.doubleLongMaxGapMs) {
        classification = 'DOUBLE_LONG';
        this.lastLongEndedAt = null;
      } else {
        classification = 'LONG';
        this.lastLongEndedAt = closure.endedAt;
      }
    }

    this.counter += 1;
    return {
      id: `blink-${this.counter}-${Math.round(closure.endedAt)}`,
      classification,
      startedAt: closure.startedAt,
      endedAt: closure.endedAt,
      features: closure.features
    };
  }
}
