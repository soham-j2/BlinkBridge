export interface EyeIndicatorState {
  label: 'Eyes Closed' | 'Eyes Open' | 'Face Not Found' | 'Camera Off';
  tone: 'closed' | 'open' | 'warn';
}

export function getEyeIndicatorState(params: {
  cameraActive: boolean;
  simulatedMode: boolean;
  faceDetected: boolean;
  isClosed: boolean;
}): EyeIndicatorState {
  if (!params.cameraActive && !params.simulatedMode) {
    return { label: 'Camera Off', tone: 'warn' };
  }
  if (!params.faceDetected) {
    return { label: 'Face Not Found', tone: 'warn' };
  }
  if (params.isClosed) {
    return { label: 'Eyes Closed', tone: 'closed' };
  }
  return { label: 'Eyes Open', tone: 'open' };
}

