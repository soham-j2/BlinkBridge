import { describe, expect, it } from 'vitest';
import { getEyeIndicatorState } from './cameraPreviewState';

describe('getEyeIndicatorState', () => {
  it('returns Camera Off when neither camera nor simulated mode is active', () => {
    expect(
      getEyeIndicatorState({ cameraActive: false, simulatedMode: false, faceDetected: false, isClosed: false })
    ).toEqual({ label: 'Camera Off', tone: 'warn' });
  });

  it('returns Face Not Found when camera is active but face is missing', () => {
    expect(
      getEyeIndicatorState({ cameraActive: true, simulatedMode: false, faceDetected: false, isClosed: false })
    ).toEqual({ label: 'Face Not Found', tone: 'warn' });
  });

  it('returns Eyes Closed / Eyes Open accurately when face is detected', () => {
    expect(
      getEyeIndicatorState({ cameraActive: true, simulatedMode: false, faceDetected: true, isClosed: true })
    ).toEqual({ label: 'Eyes Closed', tone: 'closed' });

    expect(
      getEyeIndicatorState({ cameraActive: true, simulatedMode: false, faceDetected: true, isClosed: false })
    ).toEqual({ label: 'Eyes Open', tone: 'open' });
  });
});

