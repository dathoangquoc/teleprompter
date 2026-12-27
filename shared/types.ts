export interface ScriptDocument {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface PrompterSettings {
  speedWpm: number;
  fontSizePx: number;
  lineHeight: number;
  marginPercent: number;
  mirrorX: boolean;
  mirrorY: boolean;
  guideVisible: boolean;
  guidePositionPercent: number;
  countdownSeconds: 0 | 3 | 5;
  theme: 'oled' | 'amber' | 'light';
}

export const DEFAULT_SETTINGS: Readonly<PrompterSettings> = Object.freeze({
  speedWpm: 140,
  fontSizePx: 48,
  lineHeight: 1.45,
  marginPercent: 10,
  mirrorX: false,
  mirrorY: false,
  guideVisible: true,
  guidePositionPercent: 30,
  countdownSeconds: 3,
  theme: 'oled',
});

/** Accept persisted or remote values without coercing invalid input. */
export function normalizeSettings(value: unknown): PrompterSettings {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const number = (key: keyof PrompterSettings, min: number, max: number, fallback: number) => {
    const current = input[key];
    return typeof current === 'number' && Number.isFinite(current)
      ? Math.min(max, Math.max(min, current))
      : fallback;
  };
  const boolean = (key: 'mirrorX' | 'mirrorY' | 'guideVisible') => (
    typeof input[key] === 'boolean' ? input[key] : DEFAULT_SETTINGS[key]
  );
  const { countdownSeconds, theme } = input;
  return {
    speedWpm: number('speedWpm', 40, 300, DEFAULT_SETTINGS.speedWpm),
    fontSizePx: number('fontSizePx', 24, 96, DEFAULT_SETTINGS.fontSizePx),
    lineHeight: number('lineHeight', 1.1, 2, DEFAULT_SETTINGS.lineHeight),
    marginPercent: number('marginPercent', 0, 35, DEFAULT_SETTINGS.marginPercent),
    mirrorX: boolean('mirrorX'),
    mirrorY: boolean('mirrorY'),
    guideVisible: boolean('guideVisible'),
    guidePositionPercent: number('guidePositionPercent', 15, 60, DEFAULT_SETTINGS.guidePositionPercent),
    countdownSeconds: countdownSeconds === 0 || countdownSeconds === 3 || countdownSeconds === 5
      ? countdownSeconds : DEFAULT_SETTINGS.countdownSeconds,
    theme: theme === 'oled' || theme === 'amber' || theme === 'light' ? theme : DEFAULT_SETTINGS.theme,
  };
}

export interface ScriptToken {
  kind: 'text' | 'cue';
  text: string;
}

interface ScriptBlockBase {
  blockIndex: number;
  id: string;
  text: string;
  tokens: ScriptToken[];
}

export interface ParagraphBlock extends ScriptBlockBase {
  kind: 'paragraph';
}

export interface SectionBlock extends ScriptBlockBase {
  kind: 'section';
  title: string;
}

export type ScriptBlock = ParagraphBlock | SectionBlock;

export interface ParsedScript {
  blocks: ScriptBlock[];
  sections: SectionBlock[];
  totalSpokenWords: number;
}
