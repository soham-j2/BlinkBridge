import { assign, setup } from 'xstate';
import {
  timings,
  type BlinkEvent,
  type CareMode,
  type RequestMessage,
  type RequestPriority,
  type RequestStatus
} from '@blinkbridge/shared';
import { computePriority, getMenuItems, type MenuId, type MenuItem } from './menus';

export type TutorialStage = 'wake_intro' | 'wake_one_done' | 'practice' | 'complete';

export interface PendingRequest {
  category: string;
  detail: string;
  severity?: 'little' | 'medium' | 'very_bad';
  priority: RequestPriority;
  spokenSummary: string;
  displaySummary: string;
}

export type WatchPhase = 'monitoring' | 'prompting' | 'response_seen' | 'no_answer';

export interface PatientMachineContext {
  bedId: string;
  careMode: CareMode;
  watchModeEnabled: boolean;
  watchPhase: WatchPhase;
  watchPromptCount: number;
  watchLongBlinkCount: number;
  watchPausedByCamera: boolean;
  watchLabel: string | null;
  menuId: MenuId;
  highlightedIndex: number;
  roundCount: number;
  isPaused: boolean;
  pendingItemIndex: number | null;
  selectedPainLocation: string | null;
  pendingRequest: PendingRequest | null;
  activeRequest: RequestMessage | null;
  lastIotCommand: { id: string; detail: string } | null;
  nurseReply: string | null;
  tutorialStage: TutorialStage;
  tutorialPracticeCount: number;
  tutorialFailures: number;
  helpCountdownRemainingMs: number;
  confirmRemainingMs: number;
}

export type PatientMachineEvent =
  | { type: 'SET_CARE_MODE'; careMode: CareMode }
  | { type: 'GO_CALIBRATE' }
  | { type: 'CALIBRATION_DONE' }
  | { type: 'OPEN_GUIDE' }
  | { type: 'SKIP_TUTORIAL' }
  | { type: 'REPEAT_TUTORIAL' }
  | { type: 'GO_SETUP' }
  | { type: 'CLOSURE_START' }
  | { type: 'CLOSURE_DISCARDED' }
  | { type: 'BLINK'; blink: BlinkEvent }
  | { type: 'SCAN_TICK' }
  | { type: 'CONFIRM_TIMEOUT' }
  | { type: 'HELP_COUNTDOWN_DONE' }
  | { type: 'REQUEST_STATUS_UPDATE'; requestId: string; status: RequestStatus; nurseReply?: string }
  | { type: 'RESTART_SCANNING' }
  | { type: 'TRIGGER_HELP' }
  | { type: 'ENABLE_WATCH_MODE' }
  | { type: 'DISABLE_WATCH_MODE' }
  | { type: 'WATCH_ACTIVITY_DETECTED' }
  | { type: 'WATCH_PROMPT_RETRY' }
  | { type: 'WATCH_NO_ANSWER' }
  | { type: 'WATCH_CAMERA_LOST' }
  | { type: 'WATCH_CAMERA_OK' };

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildPendingRequest(
  item: MenuItem,
  selectedPainLocation: string | null
): PendingRequest {
  if (item.category === 'pain' && selectedPainLocation) {
    const severityText =
      item.severity === 'very_bad' ? 'very bad' : item.severity === 'medium' ? 'medium' : 'little';
    return {
      category: 'pain',
      detail: selectedPainLocation,
      severity: item.severity,
      priority: computePriority('pain', selectedPainLocation, item.severity),
      displaySummary: `Pain, ${selectedPainLocation}, ${severityText}`,
      spokenSummary: `Pain, ${selectedPainLocation}, ${severityText}`
    };
  }

  const category = item.category ?? 'needs';
  const detail = item.detail ?? item.id;
  return {
    category,
    detail,
    priority: computePriority(category, detail),
    displaySummary: item.label,
    spokenSummary: item.spokenLabel
  };
}

function getSelectedItem(ctx: PatientMachineContext): MenuItem {
  const items = getMenuItems(ctx.menuId, ctx.careMode);
  const idx = ctx.pendingItemIndex ?? ctx.highlightedIndex;
  return items[idx] ?? items[0];
}

export const patientMachine = setup({
  types: {
    context: {} as PatientMachineContext,
    events: {} as PatientMachineEvent
  },
  guards: {
    isDoubleLong: ({ event }) =>
      event.type === 'BLINK' && event.blink.classification === 'DOUBLE_LONG',
    isLongOrDoubleLong: ({ event }) =>
      event.type === 'BLINK' &&
      (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG'),
    isLongOnly: ({ event }) =>
      event.type === 'BLINK' && event.blink.classification === 'LONG',
    isRestGesture: ({ event }) =>
      event.type === 'BLINK' &&
      (event.blink.classification === 'REST_LONG' || event.blink.classification === 'TRIPLE_QUICK'),
    isTutorialFailedBlink: ({ event }) =>
      event.type === 'BLINK' && event.blink.classification === 'VERY_LONG',
    isSelectedHelp: ({ context }) => getSelectedItem(context).kind === 'help',
    isSelectedRest: ({ context }) => getSelectedItem(context).kind === 'rest',
    isSelectedSubmenu: ({ context }) => getSelectedItem(context).kind === 'submenu',
    isSelectedBack: ({ context }) => getSelectedItem(context).kind === 'back',
    isSelectedPainLocation: ({ context }) => getSelectedItem(context).kind === 'pain_location',
    isSelectedRequest: ({ context }) => getSelectedItem(context).kind === 'request',
    isMaxIdleRoundsReached: ({ context }) => {
      const items = getMenuItems(context.menuId, context.careMode);
      const nextIdx = (context.highlightedIndex + 1) % items.length;
      const nextRound = nextIdx === 0 ? context.roundCount + 1 : context.roundCount;
      return nextRound >= timings.stateMachine.maxIdleRounds;
    },
    isPracticeComplete: ({ context }) => context.tutorialPracticeCount + 1 >= 3
  }
}).createMachine({
  id: 'patientInteraction',
  initial: 'SETUP',
  context: {
    bedId: 'bed-1',
    careMode: 'hospital',
    watchModeEnabled: false,
    watchPhase: 'monitoring',
    watchPromptCount: 0,
    watchLongBlinkCount: 0,
    watchPausedByCamera: false,
    watchLabel: null,
    menuId: 'root',
    highlightedIndex: 0,
    roundCount: 0,
    isPaused: false,
    pendingItemIndex: null,
    selectedPainLocation: null,
    pendingRequest: null,
    activeRequest: null,
    lastIotCommand: null,
    nurseReply: null,
    tutorialStage: 'wake_intro',
    tutorialPracticeCount: 0,
    tutorialFailures: 0,
    helpCountdownRemainingMs: timings.stateMachine.helpCountdownMs,
    confirmRemainingMs: timings.stateMachine.confirmTimeoutMs
  },
  on: {
    SET_CARE_MODE: {
      actions: assign({
        careMode: ({ event }) => event.careMode,
        menuId: 'root',
        highlightedIndex: 0,
        roundCount: 0
      })
    },
    REQUEST_STATUS_UPDATE: {
      actions: assign({
        activeRequest: ({ context, event }) => {
          if (!context.activeRequest || context.activeRequest.requestId !== event.requestId) {
            return context.activeRequest;
          }
          // Never overwrite NOT_DELIVERED with SENT during automatic retries
          if (context.activeRequest.status === 'NOT_DELIVERED' && event.status === 'SENT') {
            return context.activeRequest;
          }
          return { ...context.activeRequest, status: event.status };
        },
        nurseReply: ({ context, event }) => event.nurseReply ?? context.nurseReply
      })
    },
    GO_SETUP: {
      target: '.SETUP',
      actions: assign({
        watchModeEnabled: false,
        watchPhase: 'monitoring',
        watchPromptCount: 0,
        watchLongBlinkCount: 0,
        watchPausedByCamera: false,
        watchLabel: null
      })
    },
    GO_CALIBRATE: { target: '.CALIBRATE' },
    OPEN_GUIDE: { target: '.TUTORIAL' },
    ENABLE_WATCH_MODE: {
      target: '.WATCH',
      actions: assign({
        watchModeEnabled: true,
        watchPhase: 'monitoring',
        watchPromptCount: 0,
        watchLongBlinkCount: 0,
        watchPausedByCamera: false,
        watchLabel: null
      })
    },
    DISABLE_WATCH_MODE: {
      target: '.RESTING',
      actions: assign({
        watchModeEnabled: false,
        watchPhase: 'monitoring',
        watchPromptCount: 0,
        watchLongBlinkCount: 0,
        watchPausedByCamera: false,
        watchLabel: null
      })
    }
  },
  states: {
    SETUP: {
      on: {
        CALIBRATION_DONE: {
          target: 'TUTORIAL',
          actions: assign({
            tutorialStage: 'wake_intro',
            tutorialPracticeCount: 0,
            tutorialFailures: 0
          })
        },
        SKIP_TUTORIAL: { target: 'RESTING' }
      }
    },
    CALIBRATE: {
      on: {
        CALIBRATION_DONE: {
          target: 'TUTORIAL',
          actions: assign({
            tutorialStage: 'wake_intro',
            tutorialPracticeCount: 0,
            tutorialFailures: 0
          })
        },
        SKIP_TUTORIAL: { target: 'RESTING' }
      }
    },
    TUTORIAL: {
      on: {
        SKIP_TUTORIAL: { target: 'RESTING' },
        REPEAT_TUTORIAL: {
          actions: assign({
            tutorialStage: 'wake_intro',
            tutorialPracticeCount: 0,
            tutorialFailures: 0
          })
        },
        CLOSURE_DISCARDED: {
          actions: assign({
            tutorialFailures: ({ context }) => context.tutorialFailures + 1
          })
        },
        BLINK: [
          {
            guard: 'isRestGesture',
            target: 'RESTING'
          },
          {
            guard: ({ context, event }) =>
              context.tutorialStage === 'wake_intro' &&
              event.blink.classification === 'LONG',
            actions: assign({ tutorialStage: 'wake_one_done' })
          },
          {
            guard: ({ context, event }) =>
              (context.tutorialStage === 'wake_intro' || context.tutorialStage === 'wake_one_done') &&
              event.blink.classification === 'DOUBLE_LONG',
            actions: assign({ tutorialStage: 'practice', tutorialPracticeCount: 0 })
          },
          {
            guard: ({ context, event }) =>
              context.tutorialStage === 'wake_one_done' &&
              event.blink.classification === 'LONG',
            actions: assign({ tutorialStage: 'practice', tutorialPracticeCount: 0 })
          },
          {
            guard: ({ context, event }) =>
              context.tutorialStage === 'practice' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG') &&
              context.tutorialPracticeCount + 1 >= 3,
            actions: assign({
              tutorialPracticeCount: 3,
              tutorialStage: 'complete'
            })
          },
          {
            guard: ({ context, event }) =>
              context.tutorialStage === 'practice' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG'),
            actions: assign({
              tutorialPracticeCount: ({ context }) => context.tutorialPracticeCount + 1
            })
          },
          {
            guard: ({ context, event }) =>
              context.tutorialStage === 'complete' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG'),
            target: 'RESTING'
          },
          {
            guard: 'isTutorialFailedBlink',
            actions: assign({
              tutorialFailures: ({ context }) => context.tutorialFailures + 1
            })
          }
        ]
      }
    },
    RESTING: {
      entry: assign({
        menuId: 'root',
        highlightedIndex: 0,
        roundCount: 0,
        isPaused: false,
        pendingItemIndex: null,
        selectedPainLocation: null,
        pendingRequest: null
      }),
      on: {
        BLINK: {
          guard: 'isDoubleLong',
          target: 'SCANNING'
        },
        RESTART_SCANNING: { target: 'SCANNING' }
      }
    },
    SCANNING: {
      on: {
        CLOSURE_START: {
          actions: assign({
            isPaused: true,
            pendingItemIndex: ({ context }) => context.highlightedIndex
          })
        },
        CLOSURE_DISCARDED: {
          actions: assign({
            isPaused: false,
            pendingItemIndex: null
          })
        },
        SCAN_TICK: [
          {
            guard: ({ context }) => context.isPaused,
            actions: []
          },
          {
            guard: 'isMaxIdleRoundsReached',
            target: 'RESTING'
          },
          {
            actions: assign({
              highlightedIndex: ({ context }) => {
                const items = getMenuItems(context.menuId, context.careMode);
                return (context.highlightedIndex + 1) % items.length;
              },
              roundCount: ({ context }) => {
                const items = getMenuItems(context.menuId, context.careMode);
                const nextIdx = (context.highlightedIndex + 1) % items.length;
                return nextIdx === 0 ? context.roundCount + 1 : context.roundCount;
              }
            })
          }
        ],
        BLINK: [
          {
            guard: 'isRestGesture',
            target: 'RESTING'
          },
          {
            guard: ({ context, event }) =>
              event.type === 'BLINK' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG') &&
              getSelectedItem(context).kind === 'help',
            target: 'HELP_COUNTDOWN',
            actions: assign({
              isPaused: false,
              pendingItemIndex: null
            })
          },
          {
            guard: ({ context, event }) =>
              event.type === 'BLINK' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG') &&
              getSelectedItem(context).kind === 'rest',
            target: 'RESTING',
            actions: assign({
              isPaused: false,
              pendingItemIndex: null
            })
          },
          {
            guard: ({ context, event }) =>
              event.type === 'BLINK' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG') &&
              (getSelectedItem(context).kind === 'submenu' || getSelectedItem(context).kind === 'back'),
            actions: assign({
              menuId: ({ context }) => getSelectedItem(context).nextMenu ?? 'root',
              highlightedIndex: 0,
              roundCount: 0,
              isPaused: false,
              pendingItemIndex: null
            })
          },
          {
            guard: ({ context, event }) =>
              event.type === 'BLINK' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG') &&
              getSelectedItem(context).kind === 'pain_location',
            actions: assign({
              selectedPainLocation: ({ context }) => getSelectedItem(context).detail ?? null,
              menuId: 'pain_severity',
              highlightedIndex: 0,
              roundCount: 0,
              isPaused: false,
              pendingItemIndex: null
            })
          },
          {
            guard: ({ context, event }) =>
              event.type === 'BLINK' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG') &&
              getSelectedItem(context).kind === 'iot_action',
            actions: assign({
              lastIotCommand: ({ context }) => ({
                id: createUuid(),
                detail: getSelectedItem(context).detail ?? ''
              }),
              roundCount: 0,
              isPaused: false,
              pendingItemIndex: null
            })
          },
          {
            guard: ({ context, event }) =>
              event.type === 'BLINK' &&
              (event.blink.classification === 'LONG' || event.blink.classification === 'DOUBLE_LONG') &&
              getSelectedItem(context).kind === 'request',
            target: 'CONFIRM',
            actions: assign({
              pendingRequest: ({ context }) =>
                buildPendingRequest(getSelectedItem(context), context.selectedPainLocation),
              isPaused: false,
              pendingItemIndex: null
            })
          },
          {
            // NATURAL or VERY_LONG blink: resume scanning without selecting
            actions: assign({
              isPaused: false,
              pendingItemIndex: null
            })
          }
        ],
        TRIGGER_HELP: {
          target: 'HELP_COUNTDOWN',
          actions: assign({
            isPaused: false,
            pendingItemIndex: null,
            pendingRequest: {
              category: 'help',
              detail: 'urgent_help',
              priority: 1,
              displaySummary: 'Help',
              spokenSummary: 'Help'
            }
          })
        }
      }
    },
    HELP_COUNTDOWN: {
      entry: assign({
        helpCountdownRemainingMs: timings.stateMachine.helpCountdownMs,
        pendingRequest: {
          category: 'help',
          detail: 'urgent_help',
          priority: 1,
          displaySummary: 'Help',
          spokenSummary: 'Help'
        }
      }),
      on: {
        BLINK: {
          guard: 'isLongOrDoubleLong',
          target: 'SCANNING',
          actions: assign({
            pendingRequest: null,
            highlightedIndex: 0,
            roundCount: 0
          })
        },
        HELP_COUNTDOWN_DONE: {
          target: 'SENDING'
        }
      }
    },
    CONFIRM: {
      entry: assign({
        confirmRemainingMs: timings.stateMachine.confirmTimeoutMs
      }),
      on: {
        BLINK: [
          {
            guard: 'isRestGesture',
            target: 'RESTING'
          },
          {
            guard: 'isLongOrDoubleLong',
            target: 'SENDING'
          }
        ],
        CONFIRM_TIMEOUT: {
          target: 'SCANNING',
          actions: assign({
            pendingRequest: null,
            highlightedIndex: 0,
            roundCount: 0
          })
        }
      }
    },
    SENDING: {
      entry: assign({
        activeRequest: ({ context }) => {
          const req = context.pendingRequest;
          return {
            v: 1,
            type: 'request',
            requestId: createUuid(),
            bedId: context.bedId,
            careMode: context.careMode,
            category: req?.category ?? 'help',
            detail: req?.detail ?? 'urgent_help',
            severity: req?.severity,
            priority: req?.priority ?? 1,
            createdAt: Date.now(),
            status: 'QUEUED'
          };
        },
        nurseReply: null
      }),
      always: {
        target: 'TRACKING'
      }
    },
    TRACKING: {
      on: {
        TRIGGER_HELP: {
          target: 'HELP_COUNTDOWN'
        },
        BLINK: [
          {
            guard: 'isRestGesture',
            target: 'RESTING'
          },
          {
            guard: 'isDoubleLong',
            target: 'SCANNING',
            actions: assign({
              menuId: 'root',
              highlightedIndex: 0,
              roundCount: 0
            })
          }
        ],
        RESTART_SCANNING: {
          target: 'SCANNING',
          actions: assign({
            menuId: 'root',
            highlightedIndex: 0,
            roundCount: 0
          })
        }
      }
    },
    WATCH: {
      on: {
        WATCH_CAMERA_LOST: {
          actions: assign({ watchPausedByCamera: true })
        },
        WATCH_CAMERA_OK: {
          actions: assign({ watchPausedByCamera: false })
        },
        WATCH_ACTIVITY_DETECTED: {
          guard: ({ context }) => !context.watchPausedByCamera && context.watchPhase !== 'prompting',
          actions: assign({
            watchPhase: 'prompting',
            watchPromptCount: 1,
            watchLongBlinkCount: 0,
            watchLabel: 'Activity detected, please check the patient'
          })
        },
        WATCH_PROMPT_RETRY: {
          guard: ({ context }) =>
            !context.watchPausedByCamera &&
            context.watchPhase === 'prompting' &&
            context.watchPromptCount < timings.watchMode.maxPromptRepeats,
          actions: assign({
            watchPromptCount: ({ context }) => context.watchPromptCount + 1
          })
        },
        WATCH_NO_ANSWER: {
          guard: ({ context }) => !context.watchPausedByCamera && context.watchPhase === 'prompting',
          actions: assign({
            watchPhase: 'no_answer',
            watchLongBlinkCount: 0,
            watchLabel: 'no answer'
          })
        },
        BLINK: [
          {
            // Two correct long blinks (700-3000 ms) open Yes/No and Needs labelled "Response seen, staff to confirm"
            guard: ({ context, event }) =>
              !context.watchPausedByCamera &&
              context.watchPhase === 'prompting' &&
              event.type === 'BLINK' &&
              event.blink.classification === 'LONG' &&
              context.watchLongBlinkCount + 1 >= timings.watchMode.requiredLongBlinks,
            target: 'SCANNING',
            actions: assign({
              watchPhase: 'response_seen',
              watchLongBlinkCount: timings.watchMode.requiredLongBlinks,
              watchLabel: 'Response seen, staff to confirm',
              menuId: 'watch_root',
              highlightedIndex: 0,
              roundCount: 0
            })
          },
          {
            guard: ({ context, event }) =>
              !context.watchPausedByCamera &&
              context.watchPhase === 'prompting' &&
              event.type === 'BLINK' &&
              event.blink.classification === 'LONG',
            actions: assign({
              watchLongBlinkCount: ({ context }) => context.watchLongBlinkCount + 1
            })
          },
          {
            // DOUBLE_LONG counts as 2 long blinks if it occurs during Watch Mode prompting
            guard: ({ context, event }) =>
              !context.watchPausedByCamera &&
              context.watchPhase === 'prompting' &&
              event.type === 'BLINK' &&
              event.blink.classification === 'DOUBLE_LONG',
            target: 'SCANNING',
            actions: assign({
              watchPhase: 'response_seen',
              watchLongBlinkCount: timings.watchMode.requiredLongBlinks,
              watchLabel: 'Response seen, staff to confirm',
              menuId: 'watch_root',
              highlightedIndex: 0,
              roundCount: 0
            })
          }
        ]
      }
    }
  }
});
