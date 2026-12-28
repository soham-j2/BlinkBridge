import { describe, expect, it } from 'vitest';
import { getScreenGuidance } from './screenGuidance';

describe('getScreenGuidance', () => {
  it('returns concise guidance for every patient screen', () => {
    expect(getScreenGuidance({ stateName: 'RESTING', careMode: 'hospital' })?.text).toBe(
      'Blink two longer times to call. Blink 3 times fast anytime to rest.'
    );
    expect(getScreenGuidance({ stateName: 'SCANNING', careMode: 'hospital' })?.text).toBe(
      'Close your eyes a little longer when you see what you need.'
    );
    expect(getScreenGuidance({ stateName: 'CONFIRM', careMode: 'hospital' })?.text).toBe(
      'Close your eyes again to send, or wait to cancel.'
    );
    expect(
      getScreenGuidance({ stateName: 'TRACKING', careMode: 'hospital', requestStatus: 'SENT' })?.text
    ).toBe('Your message is sent. Double blink to choose again, or blink 3 times fast to rest.');
    expect(
      getScreenGuidance({ stateName: 'TRACKING', careMode: 'hospital', requestStatus: 'NOT_DELIVERED' })?.text
    ).toBe('Your message did not reach anyone. Trying again.');
  });

  it('uses Family wording with zero nurse/hospital words in home mode', () => {
    const coming = getScreenGuidance({
      stateName: 'TRACKING',
      careMode: 'home',
      requestStatus: 'COMING'
    });
    expect(coming?.text).toBe('Family is coming.');
    expect(coming?.text.toLowerCase()).not.toContain('nurse');
    expect(coming?.text.toLowerCase()).not.toContain('hospital');
  });
});

