import { useEffect } from 'react';

interface KeyboardActions {
  toggle: () => void;
  changeSpeed: (delta: number) => void;
  retake: () => void;
  restart: () => void;
  mirror: () => void;
}

export function useKeyboardControls(actions: KeyboardActions, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const listen = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
        || target?.isContentEditable || target?.closest('input, textarea, select, [role="textbox"]')) return;
      switch (event.key.toLowerCase()) {
        case ' ':
          if (target?.closest('button, a[href], summary, [role="button"]')) return;
          if (!event.repeat) actions.toggle();
          break;
        case 'arrowup': actions.changeSpeed(10); break;
        case 'arrowdown': actions.changeSpeed(-10); break;
        case 'arrowleft': actions.retake(); break;
        case 'r': if (!event.repeat) actions.restart(); break;
        case 'm': if (!event.repeat) actions.mirror(); break;
        default: return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [actions, enabled]);
}
