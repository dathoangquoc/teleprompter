import { memo, useRef, type CSSProperties, type PointerEvent } from 'react';
import type { ParsedScript, PrompterSettings } from '../../shared/types';
import type { usePrompterEngine } from '../hooks/usePrompterEngine';

type EngineRefs = Pick<ReturnType<typeof usePrompterEngine>, 'viewportRef' | 'scrollRef' | 'textRef' | 'engine'>;

interface Props extends EngineRefs {
  script: ParsedScript;
  settings: PrompterSettings;
  onToggle: () => void;
}

export default memo(function PrompterCanvas({ script, settings, viewportRef, scrollRef, textRef, engine, onToggle }: Props) {
  const gesture = useRef<{ pointer: number; x: number; y: number; offset: number; moved: boolean } | null>(null);
  const finish = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const current = gesture.current;
    if (current?.pointer !== event.pointerId) return;
    gesture.current = null;

    if (current.moved) {
      if (!cancelled) engine.dragTo(current.offset + (current.y - event.clientY) * (settings.mirrorY ? -1 : 1));
      engine.endDrag();
    } else if (!cancelled && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 8) {
      onToggle();
    }
  };

  const style = {
    '--prompter-font': `${settings.fontSizePx}px`,
    '--prompter-line': settings.lineHeight,
    '--prompter-margin': `${settings.marginPercent}%`,
    '--prompter-guide': `${settings.guidePositionPercent}%`,
    '--prompter-tail': `${Math.max(70, 100 - settings.guidePositionPercent)}dvh`,
    '--prompter-guide-screen': `${settings.mirrorY ? 100 - settings.guidePositionPercent : settings.guidePositionPercent}%`,
    '--prompter-flip-x': settings.mirrorX ? -1 : 1,
    '--prompter-flip-y': settings.mirrorY ? -1 : 1,
  } as CSSProperties;

  return (
    <div
      className="prompter-viewport"
      ref={viewportRef}
      style={style}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || gesture.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, offset: 0, moved: false };
      }}
      onPointerMove={(event) => {
        const current = gesture.current;
        if (current?.pointer !== event.pointerId) return;
        if (!current.moved) {
          if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < 8) return;
          current.moved = true;
          current.offset = engine.startDrag();
        }
        engine.dragTo(current.offset + (current.y - event.clientY) * (settings.mirrorY ? -1 : 1));
      }}
      onPointerUp={(event) => finish(event, false)}
      onPointerCancel={(event) => finish(event, true)}
      onLostPointerCapture={(event) => finish(event, true)}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="prompter-mirror">
        <div className="prompter-scroll" ref={scrollRef}>
          <div className="prompter-text" ref={textRef}>
            {script.blocks.map((block) => {
              const content = block.tokens.map((token, i) => token.kind === 'cue'
                ? <span className="prompter-cue" key={i}>[{token.text}]</span>
                : token.text);
              return block.kind === 'section'
                ? <h2 key={block.id} data-block-index={block.blockIndex}>{content}</h2>
                : <p key={block.id} data-block-index={block.blockIndex}>{content}</p>;
            })}
          </div>
        </div>
      </div>
      {!script.blocks.length && <p className="prompter-empty">This script is empty. Add text in the library or pair a remote to edit it.</p>}
      {settings.guideVisible && <div className="prompter-guide" aria-hidden="true" />}
    </div>
  );
});
