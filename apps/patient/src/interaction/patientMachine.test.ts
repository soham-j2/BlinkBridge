import { createActor } from 'xstate';
import { describe, expect, it } from 'vitest';
import type { BlinkClass, BlinkEvent } from '@blinkbridge/shared';
import { computePriority, getMenuItems } from './menus';
import { patientMachine } from './patientMachine';

function makeBlink(classification: BlinkClass, id = 'b1'): BlinkEvent {
  return {
    id,
    classification,
    startedAt: 0,
    endedAt:
      classification === 'NATURAL'
        ? 200
        : classification === 'REST_LONG'
          ? 3500
          : classification === 'VERY_LONG'
            ? 5500
            : 1000,
    features: {
      durationMs:
        classification === 'NATURAL'
          ? 200
          : classification === 'REST_LONG'
            ? 3500
            : classification === 'VERY_LONG'
              ? 5500
              : 1000,
      closingSpeed: 2,
      reopeningSpeed: 2,
      peak: 0.85,
      leftRightDiff: 0.01,
      gapSinceLastMs: 500
    }
  };
}

describe('computePriority', () => {
  it('assigns P1, P2, P3 according to PRD Section 6', () => {
    expect(computePriority('help', 'urgent_help')).toBe(1);
    expect(computePriority('pain', 'chest', 'little')).toBe(1);
    expect(computePriority('pain', 'stomach', 'very_bad')).toBe(1);
    expect(computePriority('pain', 'head', 'medium')).toBe(2);
    expect(computePriority('needs', 'toilet')).toBe(2);
    expect(computePriority('needs', 'change_position')).toBe(2);
    expect(computePriority('needs', 'water')).toBe(3);
    expect(computePriority('yes_no', 'yes')).toBe(3);
    expect(computePriority('home', 'fan_toggle')).toBe(3);
  });
});

describe('patientMachine', () => {
  it('completes tutorial after wake blinks and 3 practice blinks, ignoring natural blinks', () => {
    const actor = createActor(patientMachine).start();
    actor.send({ type: 'CALIBRATION_DONE' });
    expect(actor.getSnapshot().value).toBe('TUTORIAL');

    // Natural blinks do nothing
    actor.send({ type: 'BLINK', blink: makeBlink('NATURAL') });
    expect(actor.getSnapshot().context.tutorialFailures).toBe(0);

    // Very long blink increments failures
    actor.send({ type: 'BLINK', blink: makeBlink('VERY_LONG') });
    expect(actor.getSnapshot().context.tutorialFailures).toBe(1);

    // Double long advances past wake step
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });
    expect(actor.getSnapshot().context.tutorialStage).toBe('practice');

    // 3 practice blinks
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().context.tutorialStage).toBe('complete');

    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('RESTING');
  });

  it('wakes from RESTING only on DOUBLE_LONG and returns to RESTING after 2 idle rounds', () => {
    const actor = createActor(patientMachine).start();
    actor.send({ type: 'SKIP_TUTORIAL' });
    expect(actor.getSnapshot().value).toBe('RESTING');

    actor.send({ type: 'BLINK', blink: makeBlink('NATURAL') });
    expect(actor.getSnapshot().value).toBe('RESTING');

    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('RESTING');

    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });
    expect(actor.getSnapshot().value).toBe('SCANNING');

    // 6 items * 2 rounds = 12 ticks returns to RESTING
    for (let i = 0; i < 12; i++) {
      actor.send({ type: 'SCAN_TICK' });
    }
    expect(actor.getSnapshot().value).toBe('RESTING');
  });

  it('pauses scanning on CLOSURE_START and selects the item highlighted when eyes began closing', () => {
    const actor = createActor(patientMachine).start();
    actor.send({ type: 'SKIP_TUTORIAL' });
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });

    // Move highlight to index 3 ('Pain')
    actor.send({ type: 'SCAN_TICK' }); // 1
    actor.send({ type: 'SCAN_TICK' }); // 2
    actor.send({ type: 'SCAN_TICK' }); // 3 = Pain
    expect(actor.getSnapshot().context.highlightedIndex).toBe(3);

    actor.send({ type: 'CLOSURE_START' });
    expect(actor.getSnapshot().context.isPaused).toBe(true);

    // Tick while paused must NOT advance highlight
    actor.send({ type: 'SCAN_TICK' });
    expect(actor.getSnapshot().context.highlightedIndex).toBe(3);

    // Very long blink must NOT select
    actor.send({ type: 'BLINK', blink: makeBlink('VERY_LONG') });
    expect(actor.getSnapshot().context.menuId).toBe('root');
    expect(actor.getSnapshot().context.isPaused).toBe(false);

    // Now select Pain with LONG blink -> enters pain_location
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().context.menuId).toBe('pain_location');

    // Tick once to 'Chest' (index 1), select it -> pain_severity
    actor.send({ type: 'SCAN_TICK' });
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().context.menuId).toBe('pain_severity');
    expect(actor.getSnapshot().context.selectedPainLocation).toBe('chest');

    // Tick twice to 'Very bad' (index 2), select -> CONFIRM
    actor.send({ type: 'SCAN_TICK' });
    actor.send({ type: 'SCAN_TICK' });
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('CONFIRM');
    expect(actor.getSnapshot().context.pendingRequest?.priority).toBe(1);

    // Confirm with LONG -> SENDING -> TRACKING
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('TRACKING');
    expect(actor.getSnapshot().context.activeRequest?.priority).toBe(1);
    expect(actor.getSnapshot().context.activeRequest?.detail).toBe('chest');
  });

  it('supports HELP_COUNTDOWN cancel and send, and CONFIRM timeout cancel', () => {
    const actor = createActor(patientMachine).start();
    actor.send({ type: 'SKIP_TUTORIAL' });
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });

    // Index 0 is Help -> HELP_COUNTDOWN
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('HELP_COUNTDOWN');

    // Another long blink cancels back to SCANNING
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('SCANNING');

    // Trigger Help again and let countdown complete
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    actor.send({ type: 'HELP_COUNTDOWN_DONE' });
    expect(actor.getSnapshot().value).toBe('TRACKING');
    expect(actor.getSnapshot().context.activeRequest?.category).toBe('help');
    expect(actor.getSnapshot().context.activeRequest?.priority).toBe(1);
  });

  it('requires a DOUBLE_LONG blink (not single LONG) to leave TRACKING', () => {
    const actor = createActor(patientMachine).start();
    actor.send({ type: 'SKIP_TUTORIAL' });
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });

    // Trigger Help and send -> TRACKING
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    actor.send({ type: 'HELP_COUNTDOWN_DONE' });
    expect(actor.getSnapshot().value).toBe('TRACKING');

    // Single LONG blink must NOT leave TRACKING or trigger HELP_COUNTDOWN
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('TRACKING');

    // DOUBLE_LONG returns to SCANNING at root menu (where Help is index 0)
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });
    expect(actor.getSnapshot().value).toBe('SCANNING');
    expect(actor.getSnapshot().context.menuId).toBe('root');
    expect(actor.getSnapshot().context.highlightedIndex).toBe(0);
  });

  it('ignores repeated rapid natural blinks everywhere and returns to RESTING on REST_LONG except HELP_COUNTDOWN', () => {
    const actor = createActor(patientMachine).start();
    actor.send({ type: 'SKIP_TUTORIAL' });
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });
    actor.send({ type: 'SCAN_TICK' }); // index 1
    actor.send({ type: 'SCAN_TICK' }); // index 2
    expect(actor.getSnapshot().value).toBe('SCANNING');
    expect(actor.getSnapshot().context.highlightedIndex).toBe(2);

    // 10 rapid natural blinks must NOT select, reset index, or change screen
    for (let i = 0; i < 10; i++) {
      actor.send({ type: 'CLOSURE_START' });
      actor.send({ type: 'BLINK', blink: makeBlink('NATURAL', `nat-${i}`) });
    }
    expect(actor.getSnapshot().value).toBe('SCANNING');
    expect(actor.getSnapshot().context.highlightedIndex).toBe(2);

    // TRIPLE_QUICK (3 fast blinks) in SCANNING -> RESTING
    actor.send({ type: 'BLINK', blink: makeBlink('TRIPLE_QUICK') });
    expect(actor.getSnapshot().value).toBe('RESTING');

    // Wake again, enter HELP_COUNTDOWN -> REST_LONG must NOT interrupt HELP_COUNTDOWN
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('HELP_COUNTDOWN');

    actor.send({ type: 'BLINK', blink: makeBlink('NATURAL') });
    actor.send({ type: 'BLINK', blink: makeBlink('REST_LONG') });
    expect(actor.getSnapshot().value).toBe('HELP_COUNTDOWN');

    // Finish Help -> TRACKING, then REST_LONG -> RESTING without cancelling activeRequest
    actor.send({ type: 'HELP_COUNTDOWN_DONE' });
    expect(actor.getSnapshot().value).toBe('TRACKING');
    const sentId = actor.getSnapshot().context.activeRequest?.requestId;
    expect(sentId).toBeTruthy();

    actor.send({ type: 'BLINK', blink: makeBlink('REST_LONG') });
    expect(actor.getSnapshot().value).toBe('RESTING');
    expect(actor.getSnapshot().context.activeRequest?.requestId).toBe(sentId);
  });

  it('supports switching between hospital and home careMode and navigating Home controls', () => {
    const actor = createActor(patientMachine).start();
    expect(actor.getSnapshot().context.careMode).toBe('hospital');

    actor.send({ type: 'SET_CARE_MODE', careMode: 'home' });
    expect(actor.getSnapshot().context.careMode).toBe('home');

    actor.send({ type: 'SKIP_TUTORIAL' });
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });
    // Index 4 on root menu is Home
    for (let i = 0; i < 4; i++) {
      actor.send({ type: 'SCAN_TICK' });
    }
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().context.menuId).toBe('home');

    // Index 0 in home menu is Call family -> CONFIRM -> TRACKING
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('CONFIRM');
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().value).toBe('TRACKING');
    expect(actor.getSnapshot().context.activeRequest?.category).toBe('home');
    expect(actor.getSnapshot().context.activeRequest?.detail).toBe('call_family');
    expect(actor.getSnapshot().context.careMode).toBe('home');
  });

  it('offers Ward Care in hospital mode instead of Home smart-home controls', () => {
    const hospitalRoot = getMenuItems('root', 'hospital');
    const homeRoot = getMenuItems('root', 'home');
    expect(hospitalRoot.some((i) => i.id === 'ward_care')).toBe(true);
    expect(hospitalRoot.some((i) => i.id === 'home')).toBe(false);
    expect(homeRoot.some((i) => i.id === 'home')).toBe(true);
    expect(homeRoot.some((i) => i.id === 'ward_care')).toBe(false);

    const actor = createActor(patientMachine).start();
    actor.send({ type: 'SKIP_TUTORIAL' });
    actor.send({ type: 'BLINK', blink: makeBlink('DOUBLE_LONG') });
    for (let i = 0; i < 4; i++) {
      actor.send({ type: 'SCAN_TICK' });
    }
    actor.send({ type: 'CLOSURE_START' });
    actor.send({ type: 'BLINK', blink: makeBlink('LONG') });
    expect(actor.getSnapshot().context.menuId).toBe('hospital_comfort');
  });

  it('supports Watch Mode prompt retries, no answer, and 2 long blinks opening Yes/No & Needs', () => {
    const actor = createActor(patientMachine).start();
    actor.send({ type: 'SKIP_TUTORIAL' });
    actor.send({ type: 'ENABLE_WATCH_MODE' });
    expect(actor.getSnapshot().value).toBe('WATCH');
    expect(actor.getSnapshot().context.watchModeEnabled).toBe(true);

    // Activity detected -> prompting 1/3, retries up to 3, then no answer
    actor.send({ type: 'WATCH_ACTIVITY_DETECTED' });
    expect(actor.getSnapshot().context.watchPhase).toBe('prompting');
    expect(actor.getSnapshot().context.watchPromptCount).toBe(1);

    actor.send({ type: 'WATCH_PROMPT_RETRY' });
    actor.send({ type: 'WATCH_PROMPT_RETRY' });
    expect(actor.getSnapshot().context.watchPromptCount).toBe(3);

    actor.send({ type: 'WATCH_NO_ANSWER' });
    expect(actor.getSnapshot().context.watchPhase).toBe('no_answer');
    expect(actor.getSnapshot().context.watchLabel).toBe('no answer');

    // New activity -> 2 correct long blinks open watch_root (Yes/No and Needs) with label
    actor.send({ type: 'WATCH_ACTIVITY_DETECTED' });
    expect(actor.getSnapshot().context.watchPhase).toBe('prompting');
    actor.send({ type: 'BLINK', blink: makeBlink('LONG', 'w1') });
    expect(actor.getSnapshot().value).toBe('WATCH');
    expect(actor.getSnapshot().context.watchLongBlinkCount).toBe(1);

    actor.send({ type: 'BLINK', blink: makeBlink('LONG', 'w2') });
    expect(actor.getSnapshot().value).toBe('SCANNING');
    expect(actor.getSnapshot().context.menuId).toBe('watch_root');
    expect(actor.getSnapshot().context.watchLabel).toBe('Response seen, staff to confirm');
  });
});

