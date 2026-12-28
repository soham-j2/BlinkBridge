import {
  timings,
  type FanSpeedLevel,
  type RoomCommand,
  type RoomDeviceGateway,
  type RoomRulesConfig,
  type RoomTelemetry
} from '@blinkbridge/shared';

export class SimulatedRoomGateway implements RoomDeviceGateway {
  private state: RoomTelemetry;
  private rules: RoomRulesConfig;
  private listeners = new Set<(s: RoomTelemetry) => void>();
  private highTempSinceMs: number | null = null;
  private lowTempSinceMs: number | null = null;
  private patientAwake = false;
  private nowFn: () => number;

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
    this.rules = {
      tempHighC: timings.homeAutomation.tempHighC,
      tempLowC: timings.homeAutomation.tempLowC,
      tempHoldMs: timings.homeAutomation.tempHoldMs,
      darkThresholdPct: 35
    };
    // Outputs off on boot; automation off until caregiver enables
    this.state = {
      connected: true,
      simulated: true,
      sensorOk: true,
      temperatureC: 25,
      lightLevelPct: 65,
      fanOn: false,
      fanSpeed: 0,
      lightOn: false,
      buzzerOn: false,
      autoEnabled: false,
      overrideUntilMs: null,
      lastActionReason: null,
      lastError: null,
      lastUpdatedAt: this.nowFn()
    };
  }

  getState(): RoomTelemetry {
    return { ...this.state };
  }

  subscribe(listener: (state: RoomTelemetry) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const l of this.listeners) {
      l(snapshot);
    }
  }

  async sendCommand(
    cmd: RoomCommand,
    value?: boolean | number | Partial<RoomRulesConfig>
  ): Promise<{ ok: boolean; error?: string }> {
    const now = this.nowFn();
    if (!this.state.connected) {
      const error = 'Device disconnected — command failed';
      this.state = { ...this.state, lastError: error, lastUpdatedAt: now };
      this.emit();
      return { ok: false, error };
    }

    const overrideUntil = now + timings.homeAutomation.manualOverrideMs;

    switch (cmd) {
      case 'fan_on':
        this.state = {
          ...this.state,
          fanOn: true,
          fanSpeed: this.state.fanSpeed === 0 ? 2 : this.state.fanSpeed,
          overrideUntilMs: overrideUntil,
          lastActionReason: 'Fan on: manual command (30m override)',
          lastError: null,
          lastUpdatedAt: now
        };
        break;
      case 'fan_off':
        this.state = {
          ...this.state,
          fanOn: false,
          fanSpeed: 0,
          overrideUntilMs: overrideUntil,
          lastActionReason: 'Fan off: manual command (30m override)',
          lastError: null,
          lastUpdatedAt: now
        };
        break;
      case 'fan_speed': {
        const raw = typeof value === 'number' ? value : 0;
        const level = Math.max(0, Math.min(3, Math.round(raw))) as FanSpeedLevel;
        const label = level === 0 ? 'OFF' : level === 1 ? 'LOW (33%)' : level === 2 ? 'MED (66%)' : 'HIGH (100%)';
        this.state = {
          ...this.state,
          fanOn: level > 0,
          fanSpeed: level,
          overrideUntilMs: overrideUntil,
          lastActionReason: `Fan speed set to ${label} (30m override)`,
          lastError: null,
          lastUpdatedAt: now
        };
        break;
      }
      case 'light_on':
        this.state = {
          ...this.state,
          lightOn: true,
          overrideUntilMs: overrideUntil,
          lastActionReason: 'Lamp on: manual command (30m override)',
          lastError: null,
          lastUpdatedAt: now
        };
        break;
      case 'light_off':
        this.state = {
          ...this.state,
          lightOn: false,
          overrideUntilMs: overrideUntil,
          lastActionReason: 'Lamp off: manual command (30m override)',
          lastError: null,
          lastUpdatedAt: now
        };
        break;
      case 'buzz':
        this.state = {
          ...this.state,
          buzzerOn: true,
          lastActionReason: 'Buzzer on',
          lastError: null,
          lastUpdatedAt: now
        };
        break;
      case 'buzz_off':
        this.state = {
          ...this.state,
          buzzerOn: false,
          lastActionReason: 'Buzzer acknowledged off',
          lastError: null,
          lastUpdatedAt: now
        };
        break;
      case 'set_auto':
        this.state = {
          ...this.state,
          autoEnabled: Boolean(value),
          lastActionReason: value ? 'Automation enabled by caregiver' : 'Automation disabled',
          lastError: null,
          lastUpdatedAt: now
        };
        if (this.state.autoEnabled) {
          this.evaluateRules(now);
        }
        break;
      case 'set_rules':
        if (value && typeof value === 'object') {
          this.rules = { ...this.rules, ...value };
        }
        break;
    }

    this.emit();
    return { ok: true };
  }

  setSimulatedSensors(temperatureC: number, lightLevelPct: number): void {
    const now = this.nowFn();
    this.state = {
      ...this.state,
      temperatureC,
      lightLevelPct,
      lastUpdatedAt: now
    };
    this.evaluateRules(now);
    this.emit();
  }

  setDisconnected(disconnected: boolean): void {
    const now = this.nowFn();
    this.state = {
      ...this.state,
      connected: !disconnected,
      lastError: disconnected ? 'Simulated ESP32 device disconnected' : null,
      lastUpdatedAt: now
    };
    if (disconnected) {
      this.highTempSinceMs = null;
      this.lowTempSinceMs = null;
    }
    this.emit();
  }

  notifyPatientContext(params: {
    isAwake: boolean;
    isResting: boolean;
    priority1Active: boolean;
  }): void {
    const now = this.nowFn();
    this.patientAwake = params.isAwake;

    if (!this.state.connected || !this.state.autoEnabled || !this.state.sensorOk) {
      return;
    }

    let changed = false;
    if (params.priority1Active && (!this.state.buzzerOn || !this.state.lightOn)) {
      this.state = {
        ...this.state,
        buzzerOn: true,
        lightOn: true,
        lastActionReason: 'Buzzer & lamp on: Priority 1 alert',
        lastUpdatedAt: now
      };
      changed = true;
    } else if (!params.priority1Active && this.state.buzzerOn) {
      this.state = {
        ...this.state,
        buzzerOn: false,
        lastUpdatedAt: now
      };
      changed = true;
    }

    if (params.isResting && this.state.lightOn) {
      this.state = {
        ...this.state,
        lightOn: false,
        lastActionReason: 'Lamp off: patient resting (fan unchanged)',
        lastUpdatedAt: now
      };
      changed = true;
    }

    if (this.evaluateRules(now)) {
      changed = true;
    }

    if (changed) {
      this.emit();
    }
  }

  tickAutomation(): void {
    const now = this.nowFn();
    if (this.evaluateRules(now)) {
      this.emit();
    }
  }

  private evaluateRules(now: number): boolean {
    if (!this.state.connected || !this.state.autoEnabled || !this.state.sensorOk) {
      this.highTempSinceMs = null;
      this.lowTempSinceMs = null;
      return false;
    }

    const overrideActive =
      this.state.overrideUntilMs !== null && now < this.state.overrideUntilMs;
    if (overrideActive) {
      return false;
    }

    let changed = false;

    // Temperature > tempHighC for tempHoldMs -> fan on
    if (this.state.temperatureC > this.rules.tempHighC) {
      this.lowTempSinceMs = null;
      if (this.highTempSinceMs === null) {
        this.highTempSinceMs = now;
      } else if (now - this.highTempSinceMs >= this.rules.tempHoldMs && !this.state.fanOn) {
        this.state = {
          ...this.state,
          fanOn: true,
          fanSpeed: 2,
          lastActionReason: `Fan on: room is ${Math.round(this.state.temperatureC)} °C`,
          lastUpdatedAt: now
        };
        changed = true;
      }
    } else if (this.state.temperatureC < this.rules.tempLowC) {
      this.highTempSinceMs = null;
      if (this.lowTempSinceMs === null) {
        this.lowTempSinceMs = now;
      } else if (now - this.lowTempSinceMs >= this.rules.tempHoldMs && this.state.fanOn) {
        this.state = {
          ...this.state,
          fanOn: false,
          fanSpeed: 0,
          lastActionReason: `Fan off: room is ${Math.round(this.state.temperatureC)} °C`,
          lastUpdatedAt: now
        };
        changed = true;
      }
    } else {
      this.highTempSinceMs = null;
      this.lowTempSinceMs = null;
    }

    // Room dark while patient is awake -> lamp on
    if (this.patientAwake && this.state.lightLevelPct < this.rules.darkThresholdPct && !this.state.lightOn) {
      this.state = {
        ...this.state,
        lightOn: true,
        lastActionReason: `Lamp on: room is dark (${Math.round(this.state.lightLevelPct)}%)`,
        lastUpdatedAt: now
      };
      changed = true;
    }

    return changed;
  }
}

