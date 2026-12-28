import React from 'react';
import type { BlinkEngineState } from '../vision/useBlinkEngine';
import { getEyeIndicatorState } from './cameraPreviewState';

interface CameraCornerPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  engine: BlinkEngineState;
  visible: boolean;
}

/**
 * Keeps the <video> element mounted on every patient screen so MediaPipe
 * continues running even if the caregiver hides the visual preview.
 * Video stays in the browser; never recorded or transmitted.
 */
export const CameraCornerPreview: React.FC<CameraCornerPreviewProps> = ({
  videoRef,
  engine,
  visible
}) => {
  const indicator = getEyeIndicatorState({
    cameraActive: engine.cameraActive,
    simulatedMode: engine.simulatedMode,
    faceDetected: engine.faceDetected,
    isClosed: engine.isClosed
  });

  return (
    <div
      className={`camera-corner-preview ${visible ? 'visible' : 'hidden-stream'}`}
      aria-hidden={!visible}
      aria-label="Local camera preview"
    >
      <video
        ref={videoRef}
        playsInline
        muted
        className="camera-corner-video"
        style={{ display: engine.cameraActive ? 'block' : 'none' }}
      />
      {visible && !engine.cameraActive && (
        <div className="camera-corner-placeholder">
          {engine.simulatedMode ? 'SIMULATED' : 'Camera Off'}
        </div>
      )}
      {visible && (
        <div className={`camera-corner-badge ${indicator.tone}`}>
          <span className="eye-dot" />
          <span>{indicator.label}</span>
        </div>
      )}
    </div>
  );
};

