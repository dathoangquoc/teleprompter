import { normalizeSettings } from '../../shared/types';
import type { PrompterSettings, ScriptDocument } from '../../shared/types';

const SCRIPTS_KEY = 'teleprompter.scripts.v1';
const SETTINGS_KEY = 'teleprompter.settings.v1';

const SAMPLE: ScriptDocument = {
  id: 'sample',
  title: 'First take',
  content: `# Opening

Take a breath. [PAUSE] Look right into the lens and speak as if a friend is on the other side.

The guide marks where your eyes should rest. Set a comfortable speed and let the words come to you.

## Through the glass

If you're using a beam splitter, switch on Mirror so the reflection reads naturally. [LOOK AT CAMERA]

## Wrap

Ready for another take? Go back a line or restart from the top. [SMILE]`,
  createdAt: 0,
  updatedAt: 0,
};

function read(key: string): unknown {
  let raw: string | null;
  try {
    raw = globalThis.localStorage.getItem(key);
  } catch {
    return undefined;
  }
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    globalThis.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isScriptDocument(value: unknown): value is ScriptDocument {
  if (!value || typeof value !== 'object') return false;
  const { id, title, content, createdAt, updatedAt } = value as Record<string, unknown>;
  return typeof id === 'string' && id.length > 0 && typeof title === 'string' && typeof content === 'string'
    && typeof createdAt === 'number' && Number.isFinite(createdAt)
    && typeof updatedAt === 'number' && Number.isFinite(updatedAt);
}

export function loadScripts(): ScriptDocument[] {
  const data = read(SCRIPTS_KEY);
  if (Array.isArray(data)) return data.filter(isScriptDocument);
  // A missing library has a sample; a saved empty library stays empty.
  return data === undefined ? [{ ...SAMPLE }] : [];
}

export function getScript(id: string): ScriptDocument | undefined {
  return loadScripts().find((script) => script.id === id);
}

export function createScript(): ScriptDocument {
  const now = Date.now();
  return { id: crypto.randomUUID(), title: 'Untitled script', content: '', createdAt: now, updatedAt: now };
}

/** Returns false when browser storage rejected the write. */
export function saveScript(script: ScriptDocument): boolean {
  const scripts = loadScripts();
  const index = scripts.findIndex(({ id }) => id === script.id);
  if (index === -1) scripts.unshift(script);
  else scripts[index] = script;
  return write(SCRIPTS_KEY, scripts);
}

export function deleteScript(id: string): boolean {
  return write(SCRIPTS_KEY, loadScripts().filter((script) => script.id !== id));
}

export function loadSettings(): PrompterSettings {
  return normalizeSettings(read(SETTINGS_KEY));
}

export function saveSettings(settings: PrompterSettings): boolean {
  return write(SETTINGS_KEY, normalizeSettings(settings));
}
