import React from 'react';
import { AlertTriangle, Bell, Cpu, Fan, Lightbulb, Power, Sun, Thermometer } from 'lucide-react';
import { timings, type RoomCommand, type RoomTelemetry } from '@blinkbridge/shared';

interface RoomPanelProps {
  telemetry: RoomTelemetry;
  onCommand: (cmd: RoomCommand, value?: boolean | number) => void;
  onChangeSensors: (tempC: number, lightPct: number) => void;
  onToggleDisconnect: (disconnected: boolean) => void;
}

export const RoomPanel: React.FC<RoomPanelProps> = ({
  telemetry,
  onCommand,
  onChangeSensors,
  onToggleDisconnect
}) => {
  const overrideActive =
    telemetry.overrideUntilMs !== null && Date.now() < telemetry.overrideUntilMs;
  const luxEstimate = Math.round((telemetry.lightLevelPct / 100) * 600);

  return (
    <section className="room-panel tech" aria-label="ESP32 Room IoT Gateway">
      <div className="room-panel-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cpu size={18} /> ESP32-S3 Edge Gateway · Local Room I/O
          </h2>
          <div className="tech-mono" style={{ fontSize: 12, opacity: 0.85, marginTop: 4 }}>
            WS /ws/gateway · {telemetry.connected ? 'LINK UP (12ms)' : 'LINK DOWN'} · RULES:{' '}
            {telemetry.autoEnabled ? 'ARMED' : 'DISARMED'} · OVERRIDE:{' '}
            {overrideActive ? '30M HOLD' : 'NONE'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {telemetry.simulated && <span className="pill pill-sim">SIMULATED</span>}
          <button
            className={`btn ${telemetry.autoEnabled ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => onCommand('set_auto', !telemetry.autoEnabled)}
            disabled={!telemetry.connected}
          >
            Auto Rules: {telemetry.autoEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            className={`btn ${!telemetry.connected ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => onToggleDisconnect(telemetry.connected)}
          >
            <Power size={14} /> {telemetry.connected ? 'Disconnect Device' : 'Reconnect Device'}
          </button>
        </div>
      </div>

      {!telemetry.connected && (
        <div className="pill pill-warn" style={{ marginBottom: 12 }}>
          <AlertTriangle size={14} /> Gateway offline — local rules halted, commands rejected (4s ack timeout).
        </div>
      )}

      {telemetry.lastError && telemetry.connected && (
        <div className="pill pill-warn" style={{ marginBottom: 12 }}>
          <AlertTriangle size={14} /> {telemetry.lastError}
        </div>
      )}

      {/* Technical GPIO Device Tiles */}
      <div className="room-devices-grid">
        <div className={`room-device-card ${telemetry.fanOn ? 'on' : ''}`}>
          <div className="tech-mono gpio-tag">GPIO-04 · MOSFET PWM</div>
          <Fan
            size={40}
            className={telemetry.fanOn ? 'fan-spin' : ''}
            style={
              telemetry.fanOn
                ? { animationDuration: telemetry.fanSpeed === 1 ? '1.8s' : telemetry.fanSpeed === 2 ? '1.0s' : '0.45s' }
                : undefined
            }
          />
          <div style={{ fontWeight: 700, fontSize: 16 }}>USB Fan</div>
          <div className={`pill ${telemetry.fanOn ? 'pill-ok' : 'pill-neutral'}`}>
            {telemetry.fanSpeed === 0
              ? 'OFF (0%)'
              : telemetry.fanSpeed === 1
                ? 'LOW (33%)'
                : telemetry.fanSpeed === 2
                  ? 'MED (66%)'
                  : 'HIGH (100%)'}
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
            {([0, 1, 2, 3] as const).map((lvl) => (
              <button
                key={lvl}
                className={`btn ${telemetry.fanSpeed === lvl ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => onCommand('fan_speed', lvl)}
                disabled={!telemetry.connected}
              >
                {lvl === 0 ? 'Off' : lvl === 1 ? 'Low' : lvl === 2 ? 'Med' : 'High'}
              </button>
            ))}
          </div>
        </div>

        <div className={`room-device-card ${telemetry.lightOn ? 'lamp-glow' : ''}`}>
          <div className="tech-mono gpio-tag">GPIO-05 · RELAY CH1</div>
          <Lightbulb size={40} />
          <div style={{ fontWeight: 700, fontSize: 16 }}>LED Lamp</div>
          <div className={`pill ${telemetry.lightOn ? 'pill-sim' : 'pill-neutral'}`}>
            {telemetry.lightOn ? 'ON (5V HIGH)' : 'OFF (LOW)'}
          </div>
          <button
            className="btn btn-secondary"
            style={{ padding: '6px 14px', fontSize: 13 }}
            onClick={() => onCommand(telemetry.lightOn ? 'light_off' : 'light_on')}
            disabled={!telemetry.connected}
          >
            Toggle Lamp
          </button>
        </div>

        <div className={`room-device-card ${telemetry.buzzerOn ? 'buzzer-active' : ''}`}>
          <div className="tech-mono gpio-tag">GPIO-06 · PIEZO</div>
          <Bell size={40} />
          <div style={{ fontWeight: 700, fontSize: 16 }}>Alert Buzzer</div>
          <div className={`pill ${telemetry.buzzerOn ? 'pill-warn' : 'pill-neutral'}`}>
            {telemetry.buzzerOn ? 'ON (2.4 kHz)' : 'OFF'}
          </div>
          <button
            className="btn btn-secondary"
            style={{ padding: '6px 14px', fontSize: 13 }}
            onClick={() => onCommand(telemetry.buzzerOn ? 'buzz_off' : 'buzz')}
            disabled={!telemetry.connected}
          >
            {telemetry.buzzerOn ? 'Silence' : 'Test Buzz'}
          </button>
        </div>
      </div>

      {/* Sensor Telemetry + Simulation Sliders */}
      <div className="room-sliders">
        <label className="room-slider-row">
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 700 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Thermometer size={16} /> DHT22 Temp: {telemetry.temperatureC.toFixed(1)} °C
            </span>
            <span className="tech-mono" style={{ fontSize: 12, opacity: 0.75 }}>
              Rules: &gt;{timings.homeAutomation.tempHighC}°C ON / &lt;{timings.homeAutomation.tempLowC}°C OFF
            </span>
          </span>
          <input
            type="range"
            min={18}
            max={38}
            step={1}
            value={telemetry.temperatureC}
            onChange={(e) => onChangeSensors(Number(e.target.value), telemetry.lightLevelPct)}
          />
        </label>

        <label className="room-slider-row">
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 700 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sun size={16} /> BH1750 Light: {telemetry.lightLevelPct}% ({luxEstimate} lx)
            </span>
            <span className="tech-mono" style={{ fontSize: 12, opacity: 0.75 }}>
              Dark &lt;35% while awake → Lamp ON
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={telemetry.lightLevelPct}
            onChange={(e) => onChangeSensors(telemetry.temperatureC, Number(e.target.value))}
          />
        </label>
      </div>

      <div className="tech-mono" style={{ marginTop: 12, fontSize: 12, opacity: 0.9 }}>
        LAST_EVENT: <strong>{telemetry.lastActionReason ?? 'BOOT_SAFE_ALL_OFF'}</strong> · EYE_CONTROL: Home → Fan / Light / Auto / Silence
      </div>
    </section>
  );
};
