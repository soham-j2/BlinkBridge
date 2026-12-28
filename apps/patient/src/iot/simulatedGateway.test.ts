import { describe, expect, it } from 'vitest';
import { timings } from '@blinkbridge/shared';
import { SimulatedRoomGateway } from './simulatedGateway';

describe('SimulatedRoomGateway', () => {
  it('boots with all outputs off and automation disabled', () => {
    const gw = new SimulatedRoomGateway(() => 1000);
    const s = gw.getState();
    expect(s.simulated).toBe(true);
    expect(s.fanOn).toBe(false);
    expect(s.lightOn).toBe(false);
    expect(s.buzzerOn).toBe(false);
    expect(s.autoEnabled).toBe(false);
  });

  it('triggers temperature automation after hold time and respects 30-min manual override', async () => {
    let now = 10_000;
    const gw = new SimulatedRoomGateway(() => now);
    await gw.sendCommand('set_auto', true);

    gw.setSimulatedSensors(31, 60);
    expect(gw.getState().fanOn).toBe(false);

    now += timings.homeAutomation.tempHoldMs;
    gw.tickAutomation();
    expect(gw.getState().fanOn).toBe(true);
    expect(gw.getState().lastActionReason).toBe('Fan on: room is 31 °C');

    // Manual override turns fan off and holds for 30 min even if temp is 31°C
    await gw.sendCommand('fan_off');
    expect(gw.getState().fanOn).toBe(false);
    now += 60_000;
    gw.tickAutomation();
    expect(gw.getState().fanOn).toBe(false);

    // After 30 min override expires, automation resumes
    now += timings.homeAutomation.manualOverrideMs;
    gw.setSimulatedSensors(32, 60);
    now += timings.homeAutomation.tempHoldMs;
    gw.tickAutomation();
    expect(gw.getState().fanOn).toBe(true);
  });

  it('turns lamp on when dark & awake, off on Rest (fan unchanged), and activates buzzer on P1', async () => {
    let now = 1000;
    const gw = new SimulatedRoomGateway(() => now);
    await gw.sendCommand('set_auto', true);
    await gw.sendCommand('fan_on');
    now += timings.homeAutomation.manualOverrideMs + 1000;

    gw.setSimulatedSensors(28, 20);
    gw.notifyPatientContext({ isAwake: true, isResting: false, priority1Active: false });
    expect(gw.getState().lightOn).toBe(true);

    // Rest turns lamp off, keeps fan on
    gw.notifyPatientContext({ isAwake: false, isResting: true, priority1Active: false });
    expect(gw.getState().lightOn).toBe(false);
    expect(gw.getState().fanOn).toBe(true);

    // P1 turns buzzer and lamp on
    gw.notifyPatientContext({ isAwake: true, isResting: false, priority1Active: true });
    expect(gw.getState().buzzerOn).toBe(true);
    expect(gw.getState().lightOn).toBe(true);
  });

  it('supports fan_speed levels 0-3 (Off/Low/Med/High) and rejects commands when disconnected', async () => {
    const gw = new SimulatedRoomGateway(() => 1000);
    await gw.sendCommand('fan_speed', 3);
    expect(gw.getState().fanOn).toBe(true);
    expect(gw.getState().fanSpeed).toBe(3);

    await gw.sendCommand('fan_speed', 1);
    expect(gw.getState().fanOn).toBe(true);
    expect(gw.getState().fanSpeed).toBe(1);

    await gw.sendCommand('fan_speed', 0);
    expect(gw.getState().fanOn).toBe(false);
    expect(gw.getState().fanSpeed).toBe(0);

    gw.setDisconnected(true);
    expect(gw.getState().connected).toBe(false);
    const res = await gw.sendCommand('fan_on');
    expect(res.ok).toBe(false);
    expect(gw.getState().fanOn).toBe(false);
  });
});
