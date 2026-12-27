import type { ParsedScript, ScriptToken } from './types';

// Uppercase cues may contain digits, whitespace, and hyphens but not newlines.
const CUE = /\[([\p{Lu}][\p{Lu}\p{M}\d \t-]*)\]/gu;
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’\-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu;

function tokenize(text: string): ScriptToken[] {
  const tokens: ScriptToken[] = [];
  let offset = 0;
  for (const match of text.matchAll(CUE)) {
    const start = match.index;
    if (start > offset) tokens.push({ kind: 'text', text: text.slice(offset, start) });
    tokens.push({ kind: 'cue', text: match[1]!.trim() });
    offset = start + match[0].length;
  }
  if (offset < text.length) tokens.push({ kind: 'text', text: text.slice(offset) });
  return tokens;
}

export function parseScript(content: string): ParsedScript {
  const result: ParsedScript = { blocks: [], sections: [], totalSpokenWords: 0 };
  let paragraph: string[] = [];
  const sectionOccurrences = new Map<string, number>();

  function flushParagraph() {
    if (!paragraph.length) return;
    const text = paragraph.join('\n');
    const tokens = tokenize(text);
    const blockIndex = result.blocks.length;
    result.blocks.push({ kind: 'paragraph', blockIndex, id: `block-${blockIndex}`, text, tokens });
    for (const token of tokens) {
      if (token.kind === 'text') result.totalSpokenWords += token.text.match(WORD)?.length ?? 0;
    }
    paragraph = [];
  }

  for (const line of content.split(/\r\n?|\n/)) {
    const title = /^#{1,2} (.+)$/.exec(line)?.[1]?.trim();
    if (title) {
      flushParagraph();
      const blockIndex = result.blocks.length;
      const occurrence = (sectionOccurrences.get(title) ?? 0) + 1;
      sectionOccurrences.set(title, occurrence);
      const section = {
        kind: 'section' as const,
        id: `section-${occurrence}-${title}`,
        title,
        text: title,
        blockIndex,
        tokens: tokenize(title),
      };
      result.blocks.push(section);
      result.sections.push(section);
    } else if (line.trim()) {
      paragraph.push(line);
    } else {
      flushParagraph();
    }
  }
  flushParagraph();
  return result;
}
