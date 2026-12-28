import React from 'react';
import { AlertTriangle, Bell, Cpu, Fan, Lightbulb, Power, Sun, Thermometer } from 'lucide-react';
import { timings, type RoomCommand, type RoomTelemetry } from '@blinkbridge/shared';

interface RoomPanelProps {
  telemetry: RoomTelemetry;
  onCommand: (cmd: RoomCommand, value?: boolean | number) => void;
  onChangeSensors: (tempC: number, lightPct: number) => void;
  onToggleDisconnect: (disconnected: boolean) => void;
  compact?: boolean;
}

export const RoomPanel: React.FC<RoomPanelProps> = ({
  telemetry,
  onCommand,
  onChangeSensors,
  onToggleDisconnect,
  compact = false
}) => {
  const overrideActive =
    telemetry.overrideUntilMs !== null && Date.now() < telemetry.overrideUntilMs;
  const luxEstimate = Math.round((telemetry.lightLevelPct / 100) * 600);
  const fanDuration =
    telemetry.fanSpeed === 1 ? '1.6s' : telemetry.fanSpeed === 2 ? '0.9s' : '0.42s';
  const windowSky =
    telemetry.lightLevelPct >= 60
      ? '#bae6fd'
      : telemetry.lightLevelPct >= 30
        ? '#64748b'
        : '#0f172a';
  const roomTintOpacity = telemetry.lightOn
    ? 0
    : Math.max(0, (100 - telemetry.lightLevelPct) / 170);

  return (
    <section
      className={`room-panel tech ${compact ? 'compact' : ''}`}
      aria-label="ESP32 Room IoT Gateway"
    >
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

      {/* Realistic Live Smart Room Scene */}
      <div className="room-scene-wrap">
        <svg viewBox="0 0 440 210" className="room-scene-svg" aria-hidden="true">
          {/* Room back wall & floor */}
          <rect x="0" y="0" width="440" height="164" fill="#f4f4f5" />
          <rect x="0" y="164" width="440" height="46" fill="#e4e4e7" />
          <line x1="0" y1="164" x2="440" y2="164" stroke="#d4d4d8" strokeWidth="2" />

          {/* Window reflecting ambient outdoor light */}
          <rect x="28" y="34" width="92" height="72" rx="6" fill={windowSky} stroke="#52525b" strokeWidth="3" />
          <line x1="74" y1="34" x2="74" y2="106" stroke="#52525b" strokeWidth="2" />
          <line x1="28" y1="70" x2="120" y2="70" stroke="#52525b" strokeWidth="2" />

          {/* Wall thermostat & lux sensor */}
          <rect x="336" y="54" width="76" height="48" rx="8" fill="#18181b" stroke="#3f3f46" strokeWidth="2" />
          <text x="374" y="75" textAnchor="middle" fill="#38bdf8" fontSize="13" fontWeight="700">
            {telemetry.temperatureC.toFixed(0)}°C
          </text>
          <text x="374" y="92" textAnchor="middle" fill="#a1a1aa" fontSize="10" fontWeight="600">
            {telemetry.lightLevelPct}% · {luxEstimate}lx
          </text>

          {/* Patient Bed & Bedside Table */}
          <rect x="144" y="138" width="160" height="32" rx="6" fill="#d4d4d8" stroke="#71717a" strokeWidth="2" />
          <rect x="144" y="114" width="10" height="62" rx="2" fill="#52525b" />
          <rect x="294" y="128" width="10" height="48" rx="2" fill="#52525b" />
          <rect x="156" y="124" width="38" height="16" rx="5" fill="#ffffff" stroke="#a1a1aa" strokeWidth="1.5" />
          <path d="M192 138 Q245 122 296 138 L296 154 L192 154 Z" fill="#0d9488" opacity="0.88" />

          {/* Bedside Table & Alert Buzzer Beacon */}
          <rect x="314" y="134" width="46" height="40" rx="4" fill="#a1a1aa" stroke="#52525b" strokeWidth="1.5" />
          <rect x="328" y="122" width="18" height="12" rx="3" fill={telemetry.buzzerOn ? '#dc2626' : '#3f3f46'} />
          {telemetry.buzzerOn && (
            <>
              <circle cx="337" cy="118" r="14" fill="none" stroke="#dc2626" strokeWidth="2" opacity="0.8" />
              <circle cx="337" cy="118" r="22" fill="none" stroke="#dc2626" strokeWidth="1.5" opacity="0.45" />
            </>
          )}

          {/* Ceiling Fan (GPIO-04) */}
          <line x1="220" y1="0" x2="220" y2="26" stroke="#3f3f46" strokeWidth="4" />
          <g
            className={telemetry.fanOn ? 'room-fan-blades' : ''}
            style={
              telemetry.fanOn
                ? { animationDuration: fanDuration, transformOrigin: '220px 30px' }
                : { transformOrigin: '220px 30px' }
            }
          >
            <ellipse cx="182" cy="30" rx="34" ry="7" fill="#27272a" />
            <ellipse cx="258" cy="30" rx="34" ry="7" fill="#27272a" />
            <circle cx="220" cy="30" r="9" fill="#0d9488" />
          </g>
          {telemetry.fanOn && (
            <g stroke="#0d9488" strokeWidth="2" strokeDasharray="4 4" opacity="0.65">
              <path d="M185 48 Q195 66 185 84" fill="none" />
              <path d="M220 50 Q230 68 220 88" fill="none" />
              <path d="M255 48 Q265 66 255 84" fill="none" />
            </g>
          )}

          {/* Ceiling / Pendant LED Lamp (GPIO-05) */}
          <line x1="374" y1="0" x2="374" y2="22" stroke="#3f3f46" strokeWidth="2.5" />
          <path d="M356 22 L392 22 L398 34 L350 34 Z" fill="#27272a" />
          <circle cx="374" cy="35" r="7" fill={telemetry.lightOn ? '#fde047' : '#71717a'} />
          {telemetry.lightOn && (
            <polygon
              points="350,35 398,35 436,164 290,164"
              fill="#fef08a"
              opacity="0.34"
            />
          )}

          {/* Ambient darkness overlay when room is dark and lamp is off */}
          {roomTintOpacity > 0 && (
            <rect
              x="0"
              y="0"
              width="440"
              height="210"
              fill="#090d12"
              opacity={roomTintOpacity}
              pointerEvents="none"
            />
          )}
        </svg>
      </div>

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

      <div
        style={{
          marginTop: 10,
          padding: '8px 12px',
          borderRadius: 10,
          background: '#f0fdfa',
          border: '1px solid #99f6e4',
          color: '#115e59',
          fontSize: 13,
          lineHeight: 1.4
        }}
      >
        <strong>How to control by blinking:</strong> Double-blink to wake → select{' '}
        <strong>Home Control</strong> → choose <strong>Fan speed</strong> (Off / Low / Med / High),{' '}
        <strong>Light on/off</strong>, <strong>Auto rules</strong>, or <strong>Silence buzzer</strong>.
        <span style={{ display: 'block', fontSize: 11, opacity: 0.85, marginTop: 2 }}>
          Last event: <strong>{telemetry.lastActionReason ?? 'BOOT_SAFE_ALL_OFF'}</strong>
        </span>
      </div>
    </section>
  );
};
