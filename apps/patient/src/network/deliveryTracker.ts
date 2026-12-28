import { timings, type RequestMessage, type RequestStatus } from '@blinkbridge/shared';

export function isDeliveredStatus(status: RequestStatus): boolean {
  return status === 'RECEIVED' || status === 'COMING' || status === 'DONE';
}

export interface DeliveryTrackerCallbacks {
  onNotDelivered: (requestId: string) => void;
  onAttemptSend: (request: RequestMessage) => void;
}

/**
 * Tracks acknowledgement of a request within ackTimeoutMs (default 5000 ms).
 * If RECEIVED/COMING/DONE is not observed in time (including when offline),
 * marks NOT_DELIVERED and retries with the exact same requestId.
 */
export class DeliveryTracker {
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private activeRequest: RequestMessage | null = null;
  private acknowledged = false;
  private readonly ackTimeoutMs: number;
  private readonly callbacks: DeliveryTrackerCallbacks;

  constructor(callbacks: DeliveryTrackerCallbacks, ackTimeoutMs = timings.network.ackTimeoutMs) {
    this.callbacks = callbacks;
    this.ackTimeoutMs = ackTimeoutMs;
  }

  start(request: RequestMessage): void {
    this.stop();
    this.activeRequest = request;
    this.acknowledged = isDeliveredStatus(request.status);
    if (this.acknowledged) return;

    this.callbacks.onAttemptSend(request);
    this.scheduleCheck();
  }

  notifyStatus(requestId: string, status: RequestStatus): void {
    if (!this.activeRequest || this.activeRequest.requestId !== requestId) return;
    if (isDeliveredStatus(status)) {
      this.acknowledged = true;
      this.clearTimer();
    }
  }

  stop(): void {
    this.clearTimer();
    this.activeRequest = null;
    this.acknowledged = false;
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleCheck(): void {
    this.clearTimer();
    this.timerId = setTimeout(() => {
      if (!this.activeRequest || this.acknowledged) return;
      this.callbacks.onNotDelivered(this.activeRequest.requestId);
      this.callbacks.onAttemptSend(this.activeRequest);
      this.scheduleCheck();
    }, this.ackTimeoutMs);
  }
}

