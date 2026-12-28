import { useEffect, useRef, useState } from 'react';
import type { PrompterSettings } from '../../shared/types';
import StepperControl from './StepperControl';

interface Props {
  title: string;
  settings: PrompterSettings;
  isPlaying: boolean;
  wantsPlayback: boolean;
  hasScriptText: boolean;
  connectionLabel: string;
  settingsOpen: boolean;
  onSettingsOpen: (open: boolean) => void;
  onToggle: () => void;
  onRetake: () => void;
  onRestart: () => void;
  onPair: () => void;
  onPatch: (patch: Partial<PrompterSettings>) => void;
}

function SettingsSheet({ settings, onPatch, onClose }: Pick<Props, 'settings' | 'onPatch'> & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const close = () => {
    ref.current?.close();
    onClose();
  };

  return (
    <dialog ref={ref} className="prompter-dialog prompter-sheet" aria-labelledby="prompter-settings-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <header>
        <div>
          <span className="prompter-kicker" aria-hidden="true">On-rig setup</span>
          <h2 id="prompter-settings-title">Display settings</h2>
        </div>
        <button type="button" className="prompter-primary" autoFocus onClick={close}>Done</button>
      </header>
      <div className="prompter-sheet-controls">
        <StepperControl label="Speed" value={settings.speedWpm} step={10} min={40} max={300} displayValue={`${settings.speedWpm} WPM`} onChange={(speedWpm) => onPatch({ speedWpm })} />
        <StepperControl label="Font size" value={settings.fontSizePx} step={4} min={24} max={96} displayValue={`${settings.fontSizePx} px`} onChange={(fontSizePx) => onPatch({ fontSizePx })} />
        <StepperControl label="Line height" value={settings.lineHeight} step={0.05} min={1.1} max={2} displayValue={settings.lineHeight.toFixed(2)} onChange={(lineHeight) => onPatch({ lineHeight })} />
        <StepperControl label="Side margins" value={settings.marginPercent} step={5} min={0} max={35} displayValue={`${settings.marginPercent}%`} onChange={(marginPercent) => onPatch({ marginPercent })} />
        <StepperControl label="Guide position" value={settings.guidePositionPercent} step={5} min={15} max={60} displayValue={`${settings.guidePositionPercent}%`} onChange={(guidePositionPercent) => onPatch({ guidePositionPercent })} />
        <div className="prompter-toggles">
          <button type="button" aria-pressed={settings.mirrorX} onClick={() => onPatch({ mirrorX: !settings.mirrorX })}>Mirror</button>
          <button type="button" aria-pressed={settings.mirrorY} onClick={() => onPatch({ mirrorY: !settings.mirrorY })}>Flip vertically</button>
          <button type="button" aria-pressed={settings.guideVisible} onClick={() => onPatch({ guideVisible: !settings.guideVisible })}>Eye-line guide</button>
        </div>
        <label className="prompter-select">Countdown
          <select value={settings.countdownSeconds} onChange={(event) => onPatch({ countdownSeconds: Number(event.target.value) as PrompterSettings['countdownSeconds'] })}>
            <option value={0}>Off</option><option value={3}>3 seconds</option><option value={5}>5 seconds</option>
          </select>
        </label>
        <label className="prompter-select">Theme
          <select value={settings.theme} onChange={(event) => onPatch({ theme: event.target.value as PrompterSettings['theme'] })}>
            <option value="oled">OLED black</option><option value="amber">Amber on black</option><option value="light">Black on white</option>
          </select>
        </label>
      </div>
    </dialog>
  );
}

export default function PrompterHud(props: Props) {
  const { title, settings, isPlaying, wantsPlayback, hasScriptText, connectionLabel, settingsOpen,
    onSettingsOpen, onToggle, onRetake, onRestart, onPair, onPatch } = props;
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    setHidden(false);
    if (!isPlaying || settingsOpen) return;
    const timer = setTimeout(() => setHidden(true), 2500);
    return () => clearTimeout(timer);
  }, [isPlaying, settingsOpen]);

  return (
    <>
      <div className="prompter-hud" data-hidden={hidden && isPlaying}>
        <header className="prompter-hud-top">
          <a href="/" aria-label="Back to script library">← Library</a>
          <div className="prompter-slate">
            <span className="prompter-kicker" aria-hidden="true">On-rig display</span>
            <h1 title={title}>{title}</h1>
          </div>
          <button type="button" className="prompter-pair-trigger" aria-haspopup="dialog"
            data-paired={connectionLabel === 'Remote paired'} onClick={onPair}>{connectionLabel || 'Pair remote'}</button>
        </header>
        <div className="prompter-hud-bottom">
          <div className="prompter-toolbar" role="group" aria-label="Playback controls">
            <button type="button" className="prompter-primary" disabled={!hasScriptText} onClick={onToggle}>{wantsPlayback ? 'Pause' : 'Play'}</button>
            <button type="button" disabled={!hasScriptText} onClick={onRetake}>Back 1 line</button>
            <button type="button" disabled={!hasScriptText} onClick={onRestart}>Restart</button>
            <button type="button" aria-pressed={settings.mirrorX} onClick={() => onPatch({ mirrorX: !settings.mirrorX })}>Mirror</button>
          </div>
          <button type="button" className="prompter-settings-trigger" aria-label="Display settings" aria-haspopup="dialog" onClick={() => onSettingsOpen(true)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2" />
              <circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>
            </svg>
          </button>
        </div>
      </div>
      {settingsOpen && <SettingsSheet settings={settings} onPatch={onPatch} onClose={() => onSettingsOpen(false)} />}
    </>
  );
}
