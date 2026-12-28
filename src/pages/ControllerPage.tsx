import { useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { parseScript } from '../../shared/scriptParser';
import { DEFAULT_SETTINGS, type PrompterSettings } from '../../shared/types';
import StepperControl from '../components/StepperControl';
import { useController } from '../hooks/useController';
import './controller.css';

const CODE = /^[A-Z2-9]{5}$/;
const tabs = ['Remote', 'Display', 'Edit'] as const;
type Tab = typeof tabs[number];

function JoinRoom({ initial = '' }: { initial?: string }) {
  const [code, setCode] = useState(initial);
  const [error, setError] = useState(initial ? 'Check the five-character room code.' : '');
  const [, navigate] = useLocation();
  function join(event: FormEvent) {
    event.preventDefault();
    const value = code.trim().toUpperCase();
    if (CODE.test(value)) navigate(`/control/${value}`);
    else setError('Enter the five-character code shown on the display.');
  }
  return <section className="remote-join" aria-labelledby="remote-join-title">
    <div className="remote-join-intro">
      <p className="remote-kicker">Two-device setup</p>
      <h1 id="remote-join-title">Join a display</h1>
      <p>Open a script on the rig and choose <strong>Pair remote</strong>. Enter the code from that screen, or scan its QR code.</p>
    </div>
    <form onSubmit={join} noValidate>
      <label htmlFor="room-code">Room code</label>
      <input id="room-code" value={code} onChange={event => { setCode(event.target.value.toUpperCase()); setError(''); }}
        maxLength={5} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCDE"
        aria-invalid={!!error} aria-describedby={error ? 'join-error' : undefined} />
      {error && <p role="alert" id="join-error">{error}</p>}
      <button className="remote-primary">Join room <span aria-hidden="true">↗</span></button>
    </form>
  </section>;
}

function DisplaySettings({ settings, onPatch }: { settings: PrompterSettings; onPatch(patch: Partial<PrompterSettings>): void }) {
  return <>
    <div className="remote-grid">
      <button type="button" aria-pressed={settings.mirrorX} onClick={() => onPatch({ mirrorX: !settings.mirrorX })}>Mirror horizontally</button>
      <button type="button" aria-pressed={settings.mirrorY} onClick={() => onPatch({ mirrorY: !settings.mirrorY })}>Flip vertically</button>
      <button type="button" aria-pressed={settings.guideVisible} onClick={() => onPatch({ guideVisible: !settings.guideVisible })}>Eye-line guide</button>
    </div>
    <div className="remote-steppers">
      <StepperControl label="Font size" value={settings.fontSizePx} min={24} max={96} step={4} displayValue={`${settings.fontSizePx} px`} onChange={fontSizePx => onPatch({ fontSizePx })} />
      <StepperControl label="Line height" value={settings.lineHeight} min={1.1} max={2} step={0.05} displayValue={settings.lineHeight.toFixed(2)} onChange={lineHeight => onPatch({ lineHeight: Number(lineHeight.toFixed(2)) })} />
      <StepperControl label="Side margins" value={settings.marginPercent} min={0} max={35} step={1} displayValue={`${settings.marginPercent}%`} onChange={marginPercent => onPatch({ marginPercent })} />
      <StepperControl label="Guide position" value={settings.guidePositionPercent} min={15} max={60} step={1} displayValue={`${settings.guidePositionPercent}%`} onChange={guidePositionPercent => onPatch({ guidePositionPercent })} />
    </div>
    <div className="remote-selects">
      <label>Countdown<select value={settings.countdownSeconds} onChange={event => onPatch({ countdownSeconds: Number(event.target.value) as PrompterSettings['countdownSeconds'] })}>
        <option value={0}>Off</option><option value={3}>3 seconds</option><option value={5}>5 seconds</option>
      </select></label>
      <label>Theme<select value={settings.theme} onChange={event => onPatch({ theme: event.target.value as PrompterSettings['theme'] })}>
        <option value="oled">OLED black</option><option value="amber">Amber</option><option value="light">Light</option>
      </select></label>
    </div>
  </>;
}

function Room({ code }: { code: string }) {
  const [tab, setTab] = useState<Tab>('Remote');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const controller = useController(code);
  const { room, ready, displays, status, command } = controller;
  const settings = room?.settings ?? DEFAULT_SETTINGS;
  const content = room?.content ?? '';
  const parsed = useMemo(() => parseScript(content), [content]);
  const active = room ? parsed.blocks[room.activeBlockIndex] : undefined;
  const script = controller.draft ?? { title: room?.title ?? '', content };
  const live = ready && displays > 0;
  const connection = live ? 'Display connected' : ready ? 'Waiting for display' :
    status === 'disconnected' ? 'Room unavailable. Check the code, or start a new room on the display.' :
    status === 'reconnecting' ? 'Reconnecting…' : 'Connecting…';

  function tabKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length :
      event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length :
        event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    setTab(tabs[next]);
    tabRefs.current[next]?.focus();
  }
  return <>
    <header className="remote-header">
      <div><p className="remote-kicker">Room <code>{code}</code></p><h1>Remote control</h1></div>
      <p className="remote-status" role="status" data-live={live}>{connection}</p>
    </header>
    <div className="remote-tabs" role="tablist" aria-label="Controller controls">
      {tabs.map((name, index) => <button key={name} type="button" role="tab" id={`${id}-${name}`} aria-controls={`${id}-panel-${name}`}
        tabIndex={tab === name ? 0 : -1} aria-selected={tab === name} onClick={() => setTab(name)} onKeyDown={event => tabKeys(event, index)}
        ref={node => { tabRefs.current[index] = node; }}>{name}</button>)}
    </div>
    {controller.error && <p className="remote-error" role="alert">{controller.error}</p>}
    {tabs.map(name => <section key={name} className="remote-panel" role="tabpanel" id={`${id}-panel-${name}`} aria-labelledby={`${id}-${name}`} hidden={tab !== name} tabIndex={0}>
      {tab === name && (name === 'Remote' ? <div className="remote-desk">
        <fieldset className="remote-controls" disabled={!live}>
          <legend>Playback</legend>
          <button className="remote-primary" onClick={() => command({ type: 'playback:set', isPlaying: !room?.isPlaying, countdown: !room?.isPlaying })}>
            <span className="remote-play-mark" data-playing={!!room?.isPlaying} aria-hidden="true" />
            {room?.isPlaying ? 'Pause' : 'Play'}
          </button>
          <button onClick={() => command({ type: 'playback:nudge', deltaLines: -1 })}>Back 1 Line</button>
          <button onClick={() => command({ type: 'playback:restart' })}>Restart</button>
          <StepperControl label="Reading speed" value={settings.speedWpm} min={40} max={300} step={10} displayValue={`${settings.speedWpm} WPM`} onChange={speedWpm => command({ type: 'settings:patch', patch: { speedWpm } })} />
        </fieldset>
        <section className="remote-preview" aria-labelledby={`${id}-now`}>
          <div className="remote-preview-head"><h2 id={`${id}-now`}>On the display</h2><span><b>{Math.round((room?.progress ?? 0) * 100)}%</b> read</span></div>
          <p className="remote-preview-text" data-active={!!active}>{active?.text ?? (room?.title || 'Waiting for a script')}</p>
          <div className="remote-preview-foot">
            <progress aria-label="Script progress" max={1} value={room?.progress ?? 0} />
            {room && <small><b>{Math.ceil(room.remainingSeconds)}</b> s remaining</small>}
          </div>
        </section>
        <fieldset className="remote-sections" disabled={!live}>
          <legend>Jump to section</legend>
          {parsed.sections.length ? parsed.sections.map(section => <button key={section.id} onClick={() => command({ type: 'playback:jumpSection', blockIndex: section.blockIndex })}>{section.title}<span aria-hidden="true">↗</span></button>) : <p>Use # headings in your script to jump between sections.</p>}
        </fieldset>
      </div> : name === 'Display' ? <fieldset className="remote-settings" disabled={!ready}>
        <legend>Display settings</legend>
        <DisplaySettings settings={settings} onPatch={patch => command({ type: 'settings:patch', patch })} />
      </fieldset> : <fieldset className="remote-edit" disabled={!room}>
        <legend>Live script editor</legend>
        <p>Changes sync to the rig automatically. Use # headings for sections and [PAUSE] for cues.</p>
        <label>Script title<input value={script.title} maxLength={200} onChange={event => controller.edit({ ...script, title: event.target.value })} /></label>
        <label>Script text<textarea value={script.content} rows={12} onChange={event => controller.edit({ ...script, content: event.target.value })} /></label>
        <p role="status">{controller.blocked ? 'Draft not synced.' : controller.draft && !ready ? 'Draft retained here until the room reconnects.' : controller.draft || controller.pending ? 'Syncing changes…' : 'Script synced.'}</p>
        {controller.blocked && <div className="remote-grid"><button onClick={controller.retry}>Retry sync</button><button onClick={controller.discard}>Discard draft</button></div>}
      </fieldset>)}
    </section>)}
  </>;
}

export default function ControllerPage({ roomCode }: { roomCode?: string }) {
  const code = roomCode?.toUpperCase() ?? '';
  return <main className="shell remote-shell">
    <nav aria-label="Teleprompter navigation" className="remote-nav"><Link href="/">← Scripts</Link>{CODE.test(code) && <Link href="/control">Change room</Link>}</nav>
    {CODE.test(code) ? <Room code={code} /> : <JoinRoom initial={code} />}
  </main>;
}
