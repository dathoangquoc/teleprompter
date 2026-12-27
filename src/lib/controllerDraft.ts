export interface ScriptText { title: string; content: string }
export interface VersionedScript extends ScriptText { revision: number }

export function sameScript(a: ScriptText, b: ScriptText) {
  return a.title === b.title && a.content === b.content;
}
