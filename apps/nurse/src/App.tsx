import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Lock,
  MessageSquarePlus,
  Send,
  Wifi,
  WifiOff
} from 'lucide-react';
import type { CareMode, RequestPriority, RequestStatus } from '@blinkbridge/shared';

function detectConsoleMode(): CareMode {
  if (typeof window === 'undefined') return 'hospital';
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'family' || window.location.pathname.includes('/family')) {
    return 'home';
  }
  return 'hospital';
}

interface NurseRequest {
  requestId: string;
  bedId: string;
  category: string;
  detail: string;
  severity?: 'little' | 'medium' | 'very_bad' | null;
  priority: RequestPriority;
  createdAt: number;
  updatedAt: number;
  status: RequestStatus;
  nurseReply?: string | null;
  escalated?: boolean;
}

interface BedHealth {
  bedId: string;
  cameraOk: boolean;
  faceDetected: boolean;
  lastHeartbeat: number;
  online: boolean;
}

function formatWait(createdAt: number, nowMs: number): string {
  const sec = Math.max(0, Math.floor((nowMs - createdAt) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTitle(req: NurseRequest): string {
  if (req.category === 'pain') {
    const sev = req.severity ? ` (${req.severity.replace('_', ' ')})` : '';
    return `Pain: ${req.detail}${sev}`;
  }
  if (req.category === 'help') return 'URGENT HELP';
  return `${req.category.replace('_', ' ')}: ${req.detail.replace('_', ' ')}`;
}

function getConsoleSessionId(): string {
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

export function App() {
  const careMode = useMemo(() => detectConsoleMode(), []);
  const sessionId = useMemo(() => getConsoleSessionId(), []);
  const isHome = careMode === 'home';

  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [demoPinHint, setDemoPinHint] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/demo-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.demoMode && data?.demoPin) {
          setDemoPinHint(String(data.demoPin));
          setPin(String(data.demoPin));
        }
      })
      .catch(() => {});
  }, []);

  const [wsConnected, setWsConnected] = useState(false);
  const [requests, setRequests] = useState<NurseRequest[]>([]);
  const [deviceHealth, setDeviceHealth] = useState<BedHealth[]>([]);
  const [watchAlerts, setWatchAlerts] = useState<
    Array<{ id: string; bedId: string; event: string; message: string; timestamp: number }>
  >([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  // P1 Question Board state
  const [qBedId, setQBedId] = useState('bed-1');
  const [qText, setQText] = useState('');
  const [qOptA, setQOptA] = useState('Yes');
  const [qOptB, setQOptB] = useState('No');
  const [qStatus, setQStatus] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  // Live timer tick
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Connect WebSocket once unlocked
  useEffect(() => {
    if (!unlocked) return;

    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/ws/console/${careMode}?session=${encodeURIComponent(sessionId)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'snapshot') {
            const incoming = (msg.requests ?? []) as NurseRequest[];
            setRequests(incoming);
            setDeviceHealth((msg.deviceHealth ?? []) as BedHealth[]);
            // Acknowledge any open SENT requests
            for (const r of incoming) {
              if (r.status === 'SENT') {
                ws.send(JSON.stringify({ type: 'ack_received', requestId: r.requestId }));
              }
            }
          } else if ((msg.type === 'request_update' || msg.type === 'escalation_alert') && msg.request) {
            const req = msg.request as NurseRequest;
            if (req.status === 'SENT') {
              ws.send(JSON.stringify({ type: 'ack_received', requestId: req.requestId }));
            }
            setRequests((prev) => {
              const idx = prev.findIndex((r) => r.requestId === req.requestId);
              if (idx === -1) return [req, ...prev];
              const next = [...prev];
              next[idx] = req;
              return next;
            });
          } else if (msg.type === 'device_health' && msg.health) {
            const h = msg.health as BedHealth;
            setDeviceHealth((prev) => {
              const idx = prev.findIndex((b) => b.bedId === h.bedId);
              if (idx === -1) return [...prev, h];
              const next = [...prev];
              next[idx] = h;
              return next;
            });
          } else if (msg.type === 'watch_alert') {
            const entry = {
              id: `${msg.timestamp ?? Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              bedId: String(msg.bedId ?? 'bed-1'),
              event: String(msg.event ?? 'activity_detected'),
              message: String(msg.message ?? 'Activity detected, please check the patient'),
              timestamp: Number(msg.timestamp ?? Date.now())
            };
            setWatchAlerts((prev) => [entry, ...prev].slice(0, 5));
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [unlocked, careMode]);

  const sortedRequests = useMemo(() => {
    return [...requests].sort((a, b) => {
      const aDone = a.status === 'DONE' ? 1 : 0;
      const bDone = b.status === 'DONE' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.createdAt - b.createdAt;
    });
  }, [requests]);

  const selectedRequest = useMemo(() => {
    if (!selectedId) return sortedRequests[0] ?? null;
    return sortedRequests.find((r) => r.requestId === selectedId) ?? sortedRequests[0] ?? null;
  }, [sortedRequests, selectedId]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    try {
      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin })
      });
      if (!res.ok) {
        setPinError('Incorrect PIN. Demo default is 2468.');
        return;
      }
      setUnlocked(true);
    } catch {
      setPinError('Cannot reach local server on port 8000.');
    }
  };

  const updateStatus = async (requestId: string, status: RequestStatus, nurseReply?: string) => {
    await fetch(`/api/requests/${requestId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, nurseReply: nurseReply || undefined })
    });
    if (nurseReply) setReplyText('');
  };

  const sendQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qText.trim()) return;
    setQStatus(null);
    const res = await fetch(`/api/question?session=${encodeURIComponent(sessionId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bedId: qBedId,
        question: qText.trim(),
        optionA: qOptA.trim() || 'Yes',
        optionB: qOptB.trim() || 'No'
      })
    });
    if (res.ok) {
      const data = await res.json();
      setQStatus(`Sent to ${qBedId} (${data.deliveredTo} connected)`);
      setQText('');
    }
  };

  if (!unlocked) {
    return (
      <div className="pin-gate">
        <form className="card" style={{ width: '100%', maxWidth: 380 }} onSubmit={handleUnlock}>
          <div className="brand-row" style={{ marginBottom: 16 }}>
            <img
              src="./logo-mark.png"
              alt="BlinkBridge"
              style={{ height: 34, width: 'auto', display: 'block' }}
            />
            <div>
              <h1 style={{ margin: 0, fontSize: 20 }}>
                {isHome ? 'Family Console' : 'Nurse Console'}
              </h1>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {isHome ? 'Enter family PIN to continue' : 'Enter staff PIN to continue'}
              </div>
            </div>
          </div>

          <label style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
            <Lock size={14} style={{ verticalAlign: 'middle' }} /> {isHome ? 'Family PIN' : 'Staff PIN'}
          </label>
          <input
            className="input"
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder={demoPinHint ? `Demo PIN: ${demoPinHint}` : 'Enter PIN'}
            autoFocus
          />
          {demoPinHint && (
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
              Demo mode: PIN <code>{demoPinHint}</code> pre-filled (verified by server).
            </div>
          )}

          {pinError && (
            <div className="pill pill-warn" style={{ marginTop: 10 }}>
              <AlertTriangle size={14} /> {pinError}
            </div>
          )}

          <button className="btn btn-dark" style={{ width: '100%', justifyContent: 'center', marginTop: 16 }} type="submit">
            Unlock Console
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="nurse-shell">
      <header className="nurse-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <a
            href={`/patient/?session=${encodeURIComponent(sessionId)}`}
            className="btn btn-secondary"
            style={{ padding: '6px 8px', borderRadius: 10, textDecoration: 'none' }}
            aria-label="Back"
            title="Back"
          >
            <ChevronLeft size={16} />
          </a>

          <a
            href={`/patient/?session=${encodeURIComponent(sessionId)}`}
            className="brand-row"
            style={{ textDecoration: 'none', color: 'inherit' }}
            title="Back to BlinkBridge Home"
          >
            <img
              src="./logo-mark.png"
              alt="BlinkBridge"
              style={{ height: 36, width: 'auto', display: 'block' }}
            />
            <div>
              <h1 style={{ margin: 0, fontSize: 22 }}>
                {isHome ? 'BlinkBridge — Family Console' : 'BlinkBridge — Nurse Console'}
              </h1>
              <div style={{ fontSize: 14, color: 'var(--muted)' }}>
                {isHome
                  ? 'Priority-sorted home requests & room status'
                  : 'Priority-sorted patient queue & bed health'}
              </div>
            </div>
          </a>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="pill" style={{ background: '#f4f4f5', color: '#18181b' }}>
            Session: {sessionId}
          </span>
          <span className={`pill ${wsConnected ? 'pill-ok' : 'pill-warn'}`}>
            {wsConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
            {wsConnected ? 'Server Connected' : 'Server Offline'}
          </span>
          <button className="btn btn-secondary" onClick={() => setUnlocked(false)}>
            Lock
          </button>
        </div>
      </header>

      {/* Watch Mode Alerts Banner */}
      {watchAlerts.length > 0 && (
        <section
          aria-label="Watch mode alerts"
          style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}
        >
          {watchAlerts.map((al) => (
            <div
              key={al.id}
              className="card"
              style={{
                padding: '12px 16px',
                border: al.event === 'camera_lost' ? '2px solid #dc2626' : '2px solid #0d9488',
                background: al.event === 'camera_lost' ? '#fef2f2' : '#f0fdfa',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AlertTriangle size={18} color={al.event === 'camera_lost' ? '#dc2626' : '#0f766e'} />
                <div>
                  <strong>
                    {isHome ? al.bedId.replace(/^bed-/i, 'ROOM ').toUpperCase() : al.bedId.toUpperCase()}
                  </strong>
                  {' — '}
                  <span>{al.message}</span>
                </div>
              </div>
              <button
                className="btn btn-secondary"
                style={{ padding: '4px 12px', fontSize: 13 }}
                onClick={() => setWatchAlerts((prev) => prev.filter((x) => x.id !== al.id))}
              >
                Dismiss
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Per-bed / per-room health strip */}
      <section className="health-strip" aria-label={isHome ? 'Room device health' : 'Per-bed device health'}>
        {deviceHealth.length === 0 ? (
          <div className="health-card" style={{ color: 'var(--muted)' }}>
            {isHome ? 'No rooms reporting heartbeats yet.' : 'No beds reporting heartbeats yet.'}
          </div>
        ) : (
          deviceHealth.map((bed) => (
            <div className="health-card" key={bed.bedId}>
              <strong>{isHome ? bed.bedId.replace(/^bed-/i, 'ROOM ').toUpperCase() : bed.bedId.toUpperCase()}</strong>
              <span className={`pill ${bed.online ? 'pill-ok' : 'pill-warn'}`}>
                {bed.online ? <Wifi size={13} /> : <WifiOff size={13} />}
                {bed.online ? 'Online' : 'Offline'}
              </span>
              <span className={`pill ${bed.cameraOk && bed.faceDetected ? 'pill-ok' : 'pill-warn'}`}>
                <Camera size={13} />
                {!bed.cameraOk ? 'Camera Off' : !bed.faceDetected ? 'Face Missing' : 'Camera OK'}
              </span>
            </div>
          ))
        )}
      </section>

      <div className="nurse-grid">
        {/* Left: Priority Queue */}
        <section className="card" aria-label="Request queue">
          <h2 style={{ margin: '0 0 14px', fontSize: 18 }}>
            Request Queue ({sortedRequests.filter((r) => r.status !== 'DONE').length} open)
          </h2>

          {sortedRequests.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 15 }}>No requests yet.</div>
          ) : (
            <div className="queue-list">
              {sortedRequests.map((req) => (
                <button
                  key={req.requestId}
                  onClick={() => setSelectedId(req.requestId)}
                  className={`queue-item p${req.priority} ${
                    selectedRequest?.requestId === req.requestId ? 'selected' : ''
                  } ${req.status === 'DONE' ? 'done' : ''}`}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span className={`pill pill-p${req.priority}`}>P{req.priority}</span>
                      <strong>{isHome ? req.bedId.replace(/^bed-/i, 'ROOM ').toUpperCase() : req.bedId.toUpperCase()}</strong>
                      <span style={{ fontWeight: 700 }}>{formatTitle(req)}</span>
                      {req.escalated && (
                        <span className="pill pill-warn">
                          <AlertTriangle size={12} /> ESCALATED
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                      Status: <strong>{req.status}</strong>
                      {req.escalated && ' · ESCALATED'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 15 }}>
                    <Clock size={15} /> {formatWait(req.createdAt, nowMs)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Right: Selected Request Detail + Question Board */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <section className="card" aria-label="Selected request detail">
            <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>Selected Request</h2>
            {!selectedRequest ? (
              <div style={{ color: 'var(--muted)' }}>Select a request from the queue.</div>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <span className={`pill pill-p${selectedRequest.priority}`}>
                    Priority {selectedRequest.priority}
                  </span>
                  <span style={{ fontSize: 20, fontWeight: 700 }}>
                    {isHome
                      ? selectedRequest.bedId.replace(/^bed-/i, 'ROOM ').toUpperCase()
                      : selectedRequest.bedId.toUpperCase()}{' '}
                    — {formatTitle(selectedRequest)}
                  </span>
                </div>

                <div style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 14 }}>
                  ID: <code>{selectedRequest.requestId}</code> · Status: <strong>{selectedRequest.status}</strong> ·
                  Waiting: <strong>{formatWait(selectedRequest.createdAt, nowMs)}</strong>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <input
                    className="input"
                    placeholder={
                      isHome
                        ? 'Optional reply (e.g., Coming in 1 min)'
                        : 'Optional reply to patient (e.g., Coming in 1 min)'
                    }
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => void updateStatus(selectedRequest.requestId, 'RECEIVED', replyText)}
                  >
                    <Check size={16} /> Received
                  </button>
                  <button
                    className="btn btn-coming"
                    onClick={() =>
                      void updateStatus(
                        selectedRequest.requestId,
                        'COMING',
                        replyText || (isHome ? 'Family is coming' : 'Nurse is coming')
                      )
                    }
                  >
                    <Send size={16} /> Coming
                  </button>
                  <button
                    className="btn btn-done"
                    onClick={() => void updateStatus(selectedRequest.requestId, 'DONE', replyText)}
                  >
                    <CheckCircle2 size={16} /> Done
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* P1 Question Board */}
          <section className="card" aria-label="Question board">
            <h2 style={{ margin: '0 0 12px', fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MessageSquarePlus size={18} /> {isHome ? 'Ask Question' : 'Ask Patient (Question Board)'}
            </h2>
            <form onSubmit={sendQuestion} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
                <input
                  className="input"
                  value={qBedId}
                  onChange={(e) => setQBedId(e.target.value)}
                  placeholder={isHome ? 'Room ID (room-1)' : 'Bed ID (bed-1)'}
                />
                <input
                  className="input"
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  placeholder="Question (e.g., Hot tea or cold water?)"
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <input
                  className="input"
                  value={qOptA}
                  onChange={(e) => setQOptA(e.target.value)}
                  placeholder="Option A"
                />
                <input
                  className="input"
                  value={qOptB}
                  onChange={(e) => setQOptB(e.target.value)}
                  placeholder="Option B"
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button className="btn btn-dark" type="submit">
                  {isHome ? 'Send to Room' : 'Send to Patient'}
                </button>
                {qStatus && <span style={{ fontSize: 13, color: 'var(--ok)' }}>{qStatus}</span>}
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

export default App;

