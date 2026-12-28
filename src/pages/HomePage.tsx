import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { parseScript } from '../../shared/scriptParser';
import type { ScriptDocument } from '../../shared/types';
import ScriptEditor from '../components/ScriptEditor';
import SeoInfoSection from '../components/SeoInfoSection';
import { createScript, deleteScript, loadScripts, loadSettings, saveScript } from '../lib/storage';
import './home.css';

function scriptTitle(script: ScriptDocument) {
  return script.title.trim() || 'Untitled script';
}

export default function HomePage() {
  const [scripts, setScripts] = useState(loadScripts);
  const [activeId, setActiveId] = useState<string>();
  const [deleteId, setDeleteId] = useState<string>();
  const [unsaved, setUnsaved] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState('');
  const [speed] = useState(() => loadSettings().speedWpm);
  const titleInput = useRef<HTMLInputElement>(null);
  const focusNewTitle = useRef(false);
  const newButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const active = scripts.find((script) => script.id === activeId) ?? scripts[0];
  const content = active?.content ?? '';
  const parsed = useMemo(() => parseScript(content), [content]);
  const duration = Math.ceil((parsed.totalSpokenWords * 60) / speed);
  const time = `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}`;
  const ready = active && content.trim() && !unsaved.has(active.id);
  const previewBlock = parsed.blocks.find(block => block.kind === 'paragraph') ?? parsed.blocks[0];
  const previewText = previewBlock?.text ?? '';
  const previewWords = previewText.slice(0, 160).trim().split(/\s+/);
  const preview = previewWords.slice(0, 12).join(' ') + (previewWords.length > 12 || previewText.length > 160 ? '…' : '');

  useLayoutEffect(() => {
    if (focusNewTitle.current) {
      titleInput.current?.focus();
      titleInput.current?.select();
      focusNewTitle.current = false;
    }
  }, [active?.id]);

  useLayoutEffect(() => {
    if (deleteId) cancelDelete.current?.focus();
  }, [deleteId]);

  function persist(script: ScriptDocument) {
    const saved = saveScript(script);
    setUnsaved((previous) => {
      const next = new Set(previous);
      if (saved) next.delete(script.id);
      else next.add(script.id);
      return next;
    });
  }

  function addScript() {
    const script = createScript();
    persist(script);
    setScripts((previous) => [script, ...previous]);
    setDeleteId(undefined);
    setError('');
    focusNewTitle.current = true;
    setActiveId(script.id);
  }

  function updateScript(script: ScriptDocument, patch: Partial<Pick<ScriptDocument, 'title' | 'content'>>) {
    const updated = { ...script, ...patch, updatedAt: Date.now() };
    persist(updated);
    setScripts((previous) => previous.map((entry) => entry.id === updated.id ? updated : entry));
  }

  function removeScript(script: ScriptDocument) {
    if (!deleteScript(script.id)) {
      setError('Could not delete this script. Browser storage may be unavailable.');
      return;
    }
    setScripts((previous) => previous.filter((entry) => entry.id !== script.id));
    setActiveId(undefined);
    setDeleteId(undefined);
    setError('');
    setUnsaved((previous) => {
      const next = new Set(previous);
      next.delete(script.id);
      return next;
    });
    newButton.current?.focus();
  }

  return (
    <main className="console-home">
      <div className="console-home__frame">
        <header className="console-home__masthead">
          <div className="console-home__brand">
            <span className="console-home__brand-mark" aria-hidden="true">
              <svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="5" width="22" height="18" rx="3" />
                <path d="M8 11h12M8 15h8" />
                <circle cx="19.5" cy="15" r="1.5" fill="currentColor" stroke="none" />
              </svg>
            </span>
            <span>Teleprompter</span>
            <span className="console-home__badge" aria-hidden="true">
              <span className="console-home__dot" />
              {scripts.length} {scripts.length === 1 ? 'script' : 'scripts'}
            </span>
          </div>
          <Link href="/control" className="console-btn console-btn--ghost">
            <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="4" width="10" height="8" rx="1.5" />
              <path d="M5 15h4" />
              <rect x="14" y="7" width="4" height="9" rx="1" />
            </svg>
            Remote Control
          </Link>
        </header>

        <div className="console-home__stage">
          <div className="console-home__lead">
            <h1>Eyes on<br className="console-home__headline-break" /> the lens.</h1>
            <p className="console-home__description">
              A free online teleprompter built like a studio console. Write a script, mirror it for beam-splitter glass, or drive playback from a second device.
            </p>
            <div className="console-home__launch">
              {ready ? (
                <Link className="console-btn console-btn--primary" href={`/prompter/${encodeURIComponent(active.id)}`}>
                  <svg className="console-home__play-icon" viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
                    <path d="M3.5 2.2v11.6L13.5 8 3.5 2.2Z" />
                  </svg>
                  Open Prompter
                </Link>
              ) : (
                <button type="button" className="console-btn console-btn--primary" disabled>
                  <svg className="console-home__play-icon" viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
                    <path d="M3.5 2.2v11.6L13.5 8 3.5 2.2Z" />
                  </svg>
                  Open Prompter
                </button>
              )}
              <span className="console-home__launch-note">
                {ready ? `Ready · ${scriptTitle(active)}` : active && unsaved.has(active.id) ? 'Save this script before opening.' : 'Add script text to start.'}
              </span>
            </div>
          </div>

          <figure className="console-monitor">
            <div className="console-monitor__bar">
              <span className="console-monitor__tally">
                <span className="console-monitor__tally-dot" data-ready={!!ready} aria-hidden="true" />
                {ready ? 'PROGRAM' : 'STANDBY'}
              </span>
              <span className="console-monitor__timecode">{preview ? `${parsed.totalSpokenWords} W · ${time}` : '0 W · 0:00'}</span>
            </div>
            <div className="console-monitor__screen" aria-hidden="true">
              <div className="console-monitor__registration" />
              <div className="console-monitor__line" />
              <p>
                {preview ? preview.split(/(\[[A-Z][A-Z\s0-9-]*\])/).map((part, index) =>
                  part.startsWith('[') && part.endsWith(']') ? <span key={index} className="console-monitor__cue">{part}</span> : part
                ) : 'Your script appears here.'}
              </p>
            </div>
            <figcaption className="console-monitor__caption">
              <span>{active ? scriptTitle(active) : 'No active script'}</span>
              <span>{speed} WPM · OLED preview</span>
            </figcaption>
          </figure>
        </div>

        <div className="console-desk">
          <section className="console-panel console-panel--library" aria-labelledby="studio-library-heading">
            <div className="console-panel__header">
              <h2 id="studio-library-heading">Script library</h2>
              <button ref={newButton} type="button" className="console-btn console-btn--compact" onClick={addScript}>
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M8 3v10M3 8h10" />
                </svg>
                New
              </button>
            </div>
            {scripts.length ? (
              <ul className="console-scripts">
                {scripts.map((script) => {
                  const isActive = script.id === active?.id;
                  const isUnsaved = unsaved.has(script.id);
                  return (
                    <li key={script.id}>
                      <button
                        type="button"
                        className="console-script"
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => { setActiveId(script.id); setDeleteId(undefined); setError(''); }}
                      >
                        <span className="console-script__indicator" data-active={isActive} aria-hidden="true" />
                        <span className="console-script__title">{scriptTitle(script)}</span>
                        {(isUnsaved || script.updatedAt === 0) && (
                          <span className="console-script__tag" data-warn={isUnsaved}>
                            {isUnsaved ? 'Unsaved' : 'Sample'}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="console-panel__empty">No scripts yet. Create a script to start your next take.</p>}
            <p className="console-panel__footnote">Stored locally in this browser. Nothing leaves your device until you pair a remote.</p>
          </section>

          <section className="console-panel console-panel--editor" aria-labelledby="studio-editor-heading">
            <div className="console-panel__header">
              <h2 id="studio-editor-heading">Script editor</h2>
              {active && (
                <button
                  ref={deleteButton}
                  type="button"
                  className="console-btn console-btn--danger console-btn--compact"
                  aria-expanded={deleteId === active.id}
                  onClick={() => setDeleteId(active.id)}
                >
                  Delete script
                </button>
              )}
            </div>
            {active ? (
              <div className="console-panel__body">
                {deleteId === active.id && (
                  <div className="console-confirm" onKeyDown={(event) => {
                    if (event.key === 'Escape') { setDeleteId(undefined); setError(''); deleteButton.current?.focus(); }
                  }}>
                    <p>Delete <strong>{scriptTitle(active)}</strong> from this browser?</p>
                    <button ref={cancelDelete} type="button" className="console-btn console-btn--compact" onClick={() => {
                      setDeleteId(undefined); setError(''); deleteButton.current?.focus();
                    }}>Cancel</button>
                    <button type="button" className="console-btn console-btn--danger console-btn--compact" onClick={() => removeScript(active)}>Delete</button>
                  </div>
                )}
                {error && <p className="console-error" role="alert">{error}</p>}
                <ScriptEditor
                  key={active.id}
                  titleRef={titleInput}
                  title={active.title}
                  content={active.content}
                  onTitleChange={(title) => updateScript(active, { title })}
                  onContentChange={(nextContent) => updateScript(active, { content: nextContent })}
                />
                <div className="console-panel__footer">
                  <span className="console-telemetry">
                    {parsed.totalSpokenWords} spoken {parsed.totalSpokenWords === 1 ? 'word' : 'words'} · {time} at {speed} WPM
                  </span>
                  {unsaved.has(active.id) ? (
                    <div className="console-save-error">
                      <span role="status">Not saved. Check browser storage.</span>
                      <button type="button" className="console-btn console-btn--compact" onClick={() => persist(active)}>Retry save</button>
                    </div>
                  ) : (
                    <span className="console-saved">
                      <span className="console-saved__dot" aria-hidden="true" />
                      {active.updatedAt === 0 ? 'Sample script' : 'Saved on this device'}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="console-panel__empty console-panel__empty--padded">
                Your next take starts here. Use <strong>New</strong> to write or paste your text.
              </p>
            )}
          </section>
        </div>
        <SeoInfoSection />
      </div>
    </main>
  );
}
