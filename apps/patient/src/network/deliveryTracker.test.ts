import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { timings, type RequestMessage } from '@blinkbridge/shared';
import { DeliveryTracker } from './deliveryTracker';

function makeRequest(id = 'req-123'): RequestMessage {
  return {
    v: 1,
    type: 'request',
    requestId: id,
    bedId: 'bed-1',
    careMode: 'hospital',
    category: 'help',
    detail: 'urgent_help',
    priority: 1,
    createdAt: 1000,
    status: 'QUEUED'
  };
}

describe('DeliveryTracker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('triggers NOT_DELIVERED after ackTimeoutMs and retries with the same requestId when unacknowledged', () => {
    const onNotDelivered = vi.fn();
    const onAttemptSend = vi.fn();
    const tracker = new DeliveryTracker({ onNotDelivered, onAttemptSend });
    const req = makeRequest('uuid-same-1');

    tracker.start(req);
    expect(onAttemptSend).toHaveBeenCalledTimes(1);
    expect(onNotDelivered).not.toHaveBeenCalled();

    // Advance just before ackTimeoutMs
    vi.advanceTimersByTime(timings.network.ackTimeoutMs - 1);
    expect(onNotDelivered).not.toHaveBeenCalled();

    // Cross ackTimeoutMs -> NOT_DELIVERED and retry with same requestId
    vi.advanceTimersByTime(1);
    expect(onNotDelivered).toHaveBeenCalledWith('uuid-same-1');
    expect(onAttemptSend).toHaveBeenCalledTimes(2);
    expect(onAttemptSend.mock.calls[1][0].requestId).toBe('uuid-same-1');

    tracker.stop();
  });

  it('cancels NOT_DELIVERED timer once RECEIVED arrives', () => {
    const onNotDelivered = vi.fn();
    const onAttemptSend = vi.fn();
    const tracker = new DeliveryTracker({ onNotDelivered, onAttemptSend });
    const req = makeRequest('uuid-ack-2');

    tracker.start(req);
    vi.advanceTimersByTime(1500);
    tracker.notifyStatus('uuid-ack-2', 'RECEIVED');

    vi.advanceTimersByTime(timings.network.ackTimeoutMs * 2);
    expect(onNotDelivered).not.toHaveBeenCalled();
    expect(onAttemptSend).toHaveBeenCalledTimes(1);

    tracker.stop();
  });
});

