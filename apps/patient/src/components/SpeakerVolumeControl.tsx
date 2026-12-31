import React, { useEffect, useRef, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';

interface SpeakerVolumeControlProps {
  volume: number;
  muted: boolean;
  onChangeVolume: (volume: number) => void;
  onToggleMute: () => void;
  buttonClassName?: string;
  theme?: 'dark' | 'light';
}

export const SpeakerVolumeControl: React.FC<SpeakerVolumeControlProps> = ({
  volume,
  muted,
  onChangeVolume,
  onToggleMute,
  buttonClassName = 'patient-staff-btn compact',
  theme = 'dark'
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  const effectivePct = muted ? 0 : Math.round(volume * 100);
  const Icon = muted || volume <= 0 ? VolumeX : volume <= 0.5 ? Volume1 : Volume2;

  return (
    <div className="volume-control-wrap" ref={wrapRef}>
      <button
        type="button"
        className={buttonClassName}
        onClick={() => setOpen((o) => !o)}
        aria-label={`Instruction volume ${effectivePct}%`}
        aria-expanded={open}
        title="Adjust instruction volume or mute"
      >
        <Icon size={15} />
        <span style={{ fontSize: 12 }}>{muted ? 'Muted' : `${effectivePct}%`}</span>
      </button>

      {open && (
        <div
          className={`volume-popover ${theme}`}
          role="dialog"
          aria-label="Instruction voice volume"
        >
          <div className="volume-popover-header">
            <span>Voice Volume</span>
            <strong>{effectivePct}%</strong>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={effectivePct}
            aria-label="Instruction volume slider"
            onChange={(e) => {
              const next = Number(e.target.value) / 100;
              onChangeVolume(next);
            }}
          />

          <div className="volume-presets">
            <button type="button" onClick={() => onChangeVolume(0.25)}>
              25%
            </button>
            <button type="button" onClick={() => onChangeVolume(0.5)}>
              50%
            </button>
            <button type="button" onClick={() => onChangeVolume(1.0)}>
              100%
            </button>
            <button type="button" onClick={onToggleMute}>
              {muted ? 'Unmute' : 'Mute'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

