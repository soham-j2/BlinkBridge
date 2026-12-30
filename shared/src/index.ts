import timings from '../timings.json' with { type: 'json' };

export { timings };
export type TimingsConfig = typeof timings;

export type CareMode = 'hospital' | 'home';

export type WatchEventKind =
  | 'activity_detected'
  | 'response_seen'
  | 'no_answer'
  | 'camera_lost';

export interface WatchAlertMessage {
  v: 1;
  type: 'watch_alert';
  bedId: string;
  careMode: CareMode;
  event: WatchEventKind;
  message: string;
  timestamp: number;
}

export type RequestStatus =
  | 'QUEUED'
  | 'SENT'
  | 'RECEIVED'
  | 'COMING'
  | 'DONE'
  | 'NOT_DELIVERED';

export type RequestPriority = 1 | 2 | 3;

export interface RequestMessage {
  v: 1;
  type: 'request';
  requestId: string;
  bedId: string;
  careMode: CareMode;
  category: string;
  detail: string;
  severity?: 'little' | 'medium' | 'very_bad';
  priority: RequestPriority;
  createdAt: number;
  status: RequestStatus;
}

export interface HeartbeatMessage {
  v: 1;
  type: 'heartbeat';
  bedId: string;
  careMode: CareMode;
  cameraOk: boolean;
  faceDetected: boolean;
  timestamp: number;
}

export interface CalibrationRecord {
  openLevel: number;
  closedLevel: number;
  closeThreshold: number;
  reopenThreshold: number;
  separation: number;
  calibratedAt: number;
}

export type BlinkClass = 'NATURAL' | 'LONG' | 'REST_LONG' | 'VERY_LONG' | 'DOUBLE_LONG' | 'TRIPLE_QUICK';

export interface BlinkFeatures {
  durationMs: number;
  closingSpeed: number;
  reopeningSpeed: number;
  peak: number;
  leftRightDiff: number;
  gapSinceLastMs: number | null;
}

export interface BlinkEvent {
  id: string;
  classification: BlinkClass;
  startedAt: number;
  endedAt: number;
  features: BlinkFeatures;
}

export type RoomCommand =
  | 'fan_on'
  | 'fan_off'
  | 'fan_speed'
  | 'light_on'
  | 'light_off'
  | 'buzz'
  | 'buzz_off'
  | 'set_auto'
  | 'set_rules';

export type FanSpeedLevel = 0 | 1 | 2 | 3;

export interface RoomRulesConfig {
  tempHighC: number;
  tempLowC: number;
  tempHoldMs: number;
  darkThresholdPct: number;
}

export interface RoomTelemetry {
  connected: boolean;
  simulated: boolean;
  sensorOk: boolean;
  temperatureC: number;
  lightLevelPct: number;
  fanOn: boolean;
  fanSpeed: FanSpeedLevel;
  lightOn: boolean;
  buzzerOn: boolean;
  autoEnabled: boolean;
  overrideUntilMs: number | null;
  lastActionReason: string | null;
  lastError: string | null;
  lastUpdatedAt: number;
}

export interface RoomDeviceGateway {
  getState(): RoomTelemetry;
  subscribe(listener: (state: RoomTelemetry) => void): () => void;
  sendCommand(
    cmd: RoomCommand,
    value?: boolean | number | Partial<RoomRulesConfig>
  ): Promise<{ ok: boolean; error?: string }>;
  notifyPatientContext?(params: { isAwake: boolean; isResting: boolean; priority1Active: boolean }): void;
}

