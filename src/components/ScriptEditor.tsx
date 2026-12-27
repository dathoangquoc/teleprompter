import { useId, useLayoutEffect, useRef } from 'react';
import type { Ref } from 'react';
import './ScriptEditor.css';

export interface ScriptEditorProps {
  title: string;
  content: string;
  onTitleChange: (title: string) => void;
  onContentChange: (content: string) => void;
  disabled?: boolean;
  titleRef?: Ref<HTMLInputElement>;
}

export function ScriptEditor({ title, content, onTitleChange, onContentChange, disabled, titleRef }: ScriptEditorProps) {
  const id = useId();
  const body = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    if (!selection.current) return;
    body.current?.setSelectionRange(...selection.current);
    selection.current = null;
  }, [content]);

  function insert(kind: 'section' | 'PAUSE' | 'LOOK AT CAMERA') {
    const input = body.current;
    if (!input || disabled) return;
    const { value, selectionStart: start, selectionEnd: end } = input;
    const after = value.slice(end);
    input.focus();
    if (kind === 'section') {
      const before = value.slice(0, start);
      const title = value.slice(start, end).trim().replace(/\s+/g, ' ') || 'Section title';
      const prefix = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const suffix = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
      const titleStart = start + prefix.length + 2;
      selection.current = [titleStart, titleStart + title.length];
      onContentChange(`${before}${prefix}# ${title}${suffix}${after}`);
    } else {
      // Insert after a selection rather than discarding any spoken text.
      const before = value.slice(0, end);
      const prefix = /\S$/.test(before) ? ' ' : '';
      const suffix = /^[\s.,!?;:]/.test(after) ? '' : ' ';
      const cue = `${prefix}[${kind}]${suffix}`;
      const caret = end + cue.length;
      selection.current = [caret, caret];
      onContentChange(before + cue + after);
    }
  }

  return (
    <div className="script-editor">
      <label htmlFor={`${id}-title`}>Title</label>
      <input
        ref={titleRef}
        id={`${id}-title`}
        type="text"
        value={title}
        disabled={disabled}
        placeholder="Untitled script"
        onChange={(event) => onTitleChange(event.currentTarget.value)}
      />
      <div className="script-editor__tools">
        <label htmlFor={`${id}-body`}>Script</label>
        <div className="script-editor__actions" role="group" aria-label="Insert into script">
          <button type="button" disabled={disabled} onClick={() => insert('section')}><span aria-hidden="true">#</span> Section</button>
          <button type="button" disabled={disabled} onClick={() => insert('PAUSE')}>[PAUSE]</button>
          <button type="button" disabled={disabled} onClick={() => insert('LOOK AT CAMERA')}>[LOOK AT CAMERA]</button>
        </div>
      </div>
      <textarea
        ref={body}
        id={`${id}-body`}
        value={content}
        rows={9}
        disabled={disabled}
        aria-describedby={`${id}-help`}
        placeholder="Paste or type your script here…"
        onChange={(event) => onContentChange(event.currentTarget.value)}
      />
      <p id={`${id}-help`} className="script-editor__hint">
        Start a line with <code>#</code> for a section. Use <code>[CUE]</code> for a silent reminder.
      </p>
    </div>
  );
}

export default ScriptEditor;
