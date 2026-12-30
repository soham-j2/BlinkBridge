import { useCallback, useEffect, useRef, useState } from 'react';
import {
  timings,
  type CareMode,
  type HeartbeatMessage,
  type RequestMessage,
  type RequestStatus,
  type WatchAlertMessage
} from '@blinkbridge/shared';

interface UsePatientSocketOptions {
  bedId: string;
  careMode: CareMode;
  cameraOk: boolean;
  faceDetected: boolean;
  onRequestUpdate: (requestId: string, status: RequestStatus, nurseReply?: string) => void;
  onRestoreRequests?: (requests: RequestMessage[]) => void;
}

export function getDemoSessionId(): string {
  if (typeof window === 'undefined') return 'default';
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('session');
  if (fromUrl) {
    window.localStorage.setItem('blinkbridge.demo.session', fromUrl);
    return fromUrl;
  }
  const existing = window.localStorage.getItem('blinkbridge.demo.session');
  if (existing) return existing;
  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : 'default';
  window.localStorage.setItem('blinkbridge.demo.session', generated);
  return generated;
}

export function usePatientSocket({
  bedId,
  careMode,
  cameraOk,
  faceDetected,
  onRequestUpdate,
  onRestoreRequests
}: UsePatientSocketOptions) {
  const sessionId = useRef(getDemoSessionId()).current;
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<RequestMessage[]>([]);
  const callbacksRef = useRef({ onRequestUpdate, onRestoreRequests });
  callbacksRef.current = { onRequestUpdate, onRestoreRequests };
  const healthRef = useRef({ cameraOk, faceDetected, careMode });
  healthRef.current = { cameraOk, faceDetected, careMode };

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/ws/patient/${bedId}?session=${encodeURIComponent(sessionId)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        // Flush any queued requests with the same requestId
        while (queueRef.current.length > 0 && ws.readyState === WebSocket.OPEN) {
          const next = queueRef.current.shift()!;
          ws.send(JSON.stringify(next));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'request_update' && msg.request) {
            callbacksRef.current.onRequestUpdate(
              msg.request.requestId,
              msg.request.status,
              msg.request.nurseReply ?? undefined
            );
          } else if (msg.type === 'restore' && Array.isArray(msg.requests)) {
            callbacksRef.current.onRestoreRequests?.(msg.requests as RequestMessage[]);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    const hbInterval = window.setInterval(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        const hb: HeartbeatMessage = {
          v: 1,
          type: 'heartbeat',
          bedId,
          careMode: healthRef.current.careMode,
          cameraOk: healthRef.current.cameraOk,
          faceDetected: healthRef.current.faceDetected,
          timestamp: Date.now()
        };
        ws.send(JSON.stringify(hb));
      }
    }, timings.network.heartbeatIntervalMs);

    return () => {
      closed = true;
      window.clearInterval(hbInterval);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [bedId]);

  const sendRequest = useCallback((req: RequestMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(req));
      return true;
    }
    if (!queueRef.current.some((q) => q.requestId === req.requestId)) {
      queueRef.current.push(req);
    }
    return false;
  }, []);

  const sendWatchAlert = useCallback((alert: WatchAlertMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(alert));
      return true;
    }
    return false;
  }, []);

  return { connected, sendRequest, sendWatchAlert };
}

