import type { CareMode, RequestStatus } from '@blinkbridge/shared';

export interface ScreenGuidance {
  key: string;
  text: string;
}

export function getScreenGuidance(params: {
  stateName: string;
  careMode: CareMode;
  requestStatus?: RequestStatus | null;
  nurseReply?: string | null;
}): ScreenGuidance | null {
  const { stateName, careMode, requestStatus, nurseReply } = params;
  const responder = careMode === 'home' ? 'Family' : 'Nurse';

  switch (stateName) {
    case 'RESTING':
      return {
        key: 'RESTING',
        text: 'Blink two longer times to call. Blink 3 times fast anytime to rest.'
      };
    case 'SCANNING':
      return {
        key: 'SCANNING',
        text: 'Close your eyes a little longer when you see what you need.'
      };
    case 'CONFIRM':
      return {
        key: 'CONFIRM',
        text: 'Close your eyes again to send, or wait to cancel.'
      };
    case 'HELP_COUNTDOWN':
      return {
        key: 'HELP_COUNTDOWN',
        text: 'Sending help soon. Close your eyes to cancel.'
      };
    case 'TRACKING':
      if (requestStatus === 'NOT_DELIVERED') {
        return {
          key: 'TRACKING:NOT_DELIVERED',
          text: 'Your message did not reach anyone. Trying again.'
        };
      }
      if (requestStatus === 'COMING') {
        return {
          key: 'TRACKING:COMING',
          text: nurseReply || `${responder} is coming.`
        };
      }
      if (requestStatus === 'DONE') {
        return {
          key: 'TRACKING:DONE',
          text: 'Your request is complete. Double blink to choose again.'
        };
      }
      return {
        key: 'TRACKING:SENT',
        text: 'Your message is sent. Double blink to choose again, or blink 3 times fast to rest.'
      };
    default:
      return null;
  }
}

