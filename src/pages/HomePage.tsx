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
  const preview = previewWords.slice(0, 11).join(' ') + (previewWords.length > 11 || previewText.length > 160 ? '…' : '');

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
    <main className="studio-home">
      <div className="studio-home__frame">
        <header className="studio-home__masthead">
          <div className="studio-home__brand">
            <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="4" width="24" height="20" rx="3" />
              <path d="M7.5 11h13m-13 3.5h13m-13 3.5h8" />
            </svg>
            <span>Teleprompter</span>
          </div>
          <Link href="/control" className="studio-home__button studio-home__button--remote">
            <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.4">
              <rect x="2" y="5" width="10" height="8" rx="1" /><path d="M5 16h4" />
              <rect x="14" y="7" width="4" height="9" rx="1" />
            </svg>
            Remote Control
          </Link>
        </header>

        <div className="studio-home__intro">
          <div className="studio-home__lead">
          <p className="studio-home__eyebrow">Rehearsal desk</p>
          <h1>Eyes on<br className="studio-home__headline-break" /> the lens.</h1>
          <p className="studio-home__description">A free online teleprompter for your next take. Write a script, mirror it for glass, or control it from a second device.</p>
          <div className="studio-home__launch">
            {ready ? (
              <Link className="studio-home__button studio-home__button--primary" href={`/prompter/${encodeURIComponent(active.id)}`}>
                <span className="studio-home__play" aria-hidden="true" /> Open Prompter
              </Link>
            ) : (
              <button type="button" className="studio-home__button studio-home__button--primary" disabled>
                <span className="studio-home__play" aria-hidden="true" /> Open Prompter
              </button>
            )}
            <span className="studio-home__launch-note">
              {ready ? `Opens ${scriptTitle(active)}` : active && unsaved.has(active.id) ? 'Save this script before opening.' : 'Add script text to start.'}
            </span>
          </div>
          </div>
          <figure className="studio-home__rig">
            <div className="studio-home__rig-screen" aria-hidden="true">
              <div className="studio-home__registration" />
              <div className="studio-home__rig-line" />
              <p>{preview ? preview.split(/(\[[A-Z][A-Z\s0-9-]*\])/).map((part, index) =>
                part.startsWith('[') && part.endsWith(']') ? <span key={index}>{part}</span> : part
              ) : 'Your script appears here.'}</p>
            </div>
            <figcaption className="studio-home__rig-header">
              <strong>Reading preview</strong>
              <span>{preview ? `${parsed.totalSpokenWords} words · ${time}` : 'No script text'}</span>
            </figcaption>
          </figure>
        </div>

        <div className="studio-home__desk">
          <section className="studio-home__library" aria-labelledby="studio-library-heading">
            <div className="studio-home__panel-header">
              <h2 id="studio-library-heading">Script library</h2>
              <button ref={newButton} type="button" className="studio-home__button studio-home__button--new" onClick={addScript}>
                <span aria-hidden="true">+</span> New script
              </button>
            </div>
            {scripts.length ? (
              <ul className="studio-home__scripts">
                {scripts.map((script) => (
                  <li key={script.id}>
                    <button type="button" className="studio-home__script" aria-current={script.id === active?.id ? 'true' : undefined}
                      onClick={() => { setActiveId(script.id); setDeleteId(undefined); setError(''); }}>
                      <span className="studio-home__script-title">{scriptTitle(script)}</span>
                      {(unsaved.has(script.id) || script.updatedAt === 0) && (
                        <span className="studio-home__script-tag">{unsaved.has(script.id) ? 'Not saved' : 'Sample'}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="studio-home__library-empty">No scripts yet. Create a script to start your next take.</p>}
            <p className="studio-home__privacy">Your library is stored in this browser.</p>
          </section>

          <section className="studio-home__editor" aria-labelledby="studio-editor-heading">
            <div className="studio-home__panel-header">
              <h2 id="studio-editor-heading">Script editor</h2>
              {active && <button ref={deleteButton} type="button" className="studio-home__button studio-home__button--delete" aria-expanded={deleteId === active.id}
                onClick={() => setDeleteId(active.id)}>Delete script</button>}
            </div>
            {active ? (
              <div className="studio-home__editor-body">
                {deleteId === active.id && (
                  <div className="studio-home__confirm" onKeyDown={(event) => {
                    if (event.key === 'Escape') { setDeleteId(undefined); setError(''); deleteButton.current?.focus(); }
                  }}>
                    <p>Delete <strong>{scriptTitle(active)}</strong> from this browser?</p>
                    <button ref={cancelDelete} type="button" className="studio-home__button" onClick={() => {
                      setDeleteId(undefined); setError(''); deleteButton.current?.focus();
                    }}>Cancel</button>
                    <button type="button" className="studio-home__button studio-home__button--delete" onClick={() => removeScript(active)}>Delete</button>
                  </div>
                )}
                {error && <p className="studio-home__error" role="alert">{error}</p>}
                <ScriptEditor key={active.id} titleRef={titleInput} title={active.title} content={active.content}
                  onTitleChange={(title) => updateScript(active, { title })}
                  onContentChange={(nextContent) => updateScript(active, { content: nextContent })} />
                <div className="studio-home__editor-footer">
                  <span>{parsed.totalSpokenWords} spoken {parsed.totalSpokenWords === 1 ? 'word' : 'words'} · {time} at {speed} WPM</span>
                  {unsaved.has(active.id) ? (
                    <div className="studio-home__save-error">
                      <span role="status">Not saved. Check browser storage.</span>
                      <button type="button" className="studio-home__button" onClick={() => persist(active)}>Retry save</button>
                    </div>
                  ) : <span className="studio-home__saved">{active.updatedAt === 0 ? 'Sample script' : 'Saved on this device'}</span>}
                </div>
              </div>
            ) : <p className="studio-home__empty">Your next take starts here. Use <strong>New script</strong> to write or paste your text.</p>}
          </section>
        </div>
        <SeoInfoSection />
      </div>
    </main>
  );
}
