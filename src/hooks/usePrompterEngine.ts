import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ParsedScript, PrompterSettings } from '../../shared/types';
import {
  activeBlockAt, clamp, elapsedSeconds, maxScrollOffset, offsetFromProgress, progressFromOffset,
  remainingReadSeconds, retakeOffset, scrollSpeed, smoothVelocity,
} from '../lib/scrollMath';

interface PlaybackView {
  isPlaying: boolean;
  countdown: number;
}

export interface PrompterTelemetry {
  progress: number;
  activeBlockIndex: number;
  remainingSeconds: number;
  isPlaying: boolean;
}

export function usePrompterEngine(
  script: ParsedScript,
  settings: PrompterSettings,
  onTelemetry: (telemetry: PrompterTelemetry) => void,
) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [playback, setPlayback] = useState<PlaybackView>({ isPlaying: false, countdown: 0 });
  const inputs = useRef({ script, settings, onTelemetry });

  const engine = useMemo(() => {
    let offset = 0;
    let maxOffset = 0;
    let tops: number[] = [];
    let velocity = 0;
    let frame: number | null = null;
    let last: number | null = null;
    let reportedAt = -Infinity;
    let dragging = false;
    let isPlaying = false;
    let countdown = 0;
    let countdownUntil = 0;

    const paint = () => {
      if (scrollRef.current) scrollRef.current.style.transform = `translate3d(0, ${-offset}px, 0)`;
    };
    const telemetry = (): PrompterTelemetry => {
      const { script, settings } = inputs.current;
      const progress = progressFromOffset(offset, maxOffset);
      return {
        progress,
        activeBlockIndex: script.blocks[activeBlockAt(tops, offset)]?.blockIndex ?? -1,
        remainingSeconds: remainingReadSeconds(progress, script.totalSpokenWords, settings.speedWpm),
        isPlaying,
      };
    };
    const report = () => {
      // A pending play intent is sent over playback:set, not paused telemetry.
      if (countdown) return;
      reportedAt = performance.now();
      inputs.current.onTelemetry(telemetry());
    };
    const updateView = () => setPlayback({ isPlaying, countdown });
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(tick);
    };
    function tick(now: number) {
      frame = null;
      const dt = last === null ? 0 : elapsedSeconds(now, last);
      last = now;

      if (countdown) {
        const seconds = Math.max(0, Math.ceil((countdownUntil - now) / 1000));
        if (seconds !== countdown) {
          countdown = seconds;
          isPlaying = seconds === 0 && maxOffset > 0;
          updateView();
          if (!countdown) report();
        }
      }

      if (!dragging && (isPlaying || velocity > 0)) {
        const { script, settings } = inputs.current;
        const target = isPlaying ? scrollSpeed(maxOffset, script.totalSpokenWords, settings.speedWpm) : 0;
        velocity = smoothVelocity(velocity, target, dt);
        offset = clamp(offset + velocity * dt, 0, maxOffset);
        paint();
        if (offset >= maxOffset) {
          velocity = 0;
          if (isPlaying) {
            isPlaying = false;
            updateView();
          }
          report();
        } else if (!isPlaying && velocity < 0.5) {
          velocity = 0;
          report();
        } else if (isPlaying && now - reportedAt >= 250) {
          report();
        }
      }

      if (!dragging && (countdown || isPlaying || velocity > 0)) schedule();
      else last = null;
    }

    const move = (next: number) => {
      offset = clamp(next, 0, maxOffset);
      paint();
      report();
    };

    return {
      measure() {
        const text = textRef.current;
        const viewport = viewportRef.current;
        if (!text || !viewport) return;
        const next = maxScrollOffset(text.offsetHeight, viewport.clientHeight, inputs.current.settings.guidePositionPercent);
        if (next !== maxOffset) offset = offsetFromProgress(progressFromOffset(offset, maxOffset), next);
        maxOffset = next;
        tops = Array.from(text.children, (block) => (block as HTMLElement).offsetTop);
        // Match the DOM after line wrapping, a script edit, or device rotation.
        paint();
        report();
      },
      setPlaying(next: boolean, withCountdown = false, immediate = false) {
        if (next && (!maxOffset || isPlaying || countdown)) return;
        if (next && offset >= maxOffset) {
          offset = 0;
          paint();
        }
        countdown = next && withCountdown ? inputs.current.settings.countdownSeconds : 0;
        countdownUntil = performance.now() + countdown * 1000;
        isPlaying = next && !countdown;
        if (immediate || countdown) velocity = 0;
        updateView();
        if (!countdown) report();
        if (!dragging && (isPlaying || countdown || velocity > 0)) schedule();
      },
      wantsPlayback: () => isPlaying || countdown > 0,
      telemetry,
      report,
      restart() {
        isPlaying = false;
        countdown = 0;
        velocity = 0;
        updateView();
        move(0);
      },
      seek: (progress: number) => move(offsetFromProgress(progress, maxOffset)),
      nudge(deltaLines: number) {
        const { fontSizePx, lineHeight } = inputs.current.settings;
        move(retakeOffset(offset, deltaLines, fontSizePx, lineHeight, maxOffset));
      },
      jump(blockIndex: number) {
        if (tops[blockIndex] !== undefined) move(tops[blockIndex]);
      },
      startDrag() {
        dragging = true;
        velocity = 0;
        return offset;
      },
      dragTo(next: number) {
        offset = clamp(next, 0, maxOffset);
        paint();
      },
      endDrag() {
        dragging = false;
        last = null;
        report();
        if (isPlaying || countdown) schedule();
      },
      dispose() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = last = null;
      },
    };
  }, []);

  useLayoutEffect(() => {
    inputs.current = { script, settings, onTelemetry };
  }, [script, settings, onTelemetry]);

  const { fontSizePx, lineHeight, marginPercent, guidePositionPercent, speedWpm } = settings;
  useLayoutEffect(() => {
    engine.measure();
  }, [engine, script, fontSizePx, lineHeight, marginPercent, guidePositionPercent, speedWpm]);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return engine.dispose;
    const observer = new ResizeObserver(engine.measure);
    if (viewportRef.current) observer.observe(viewportRef.current);
    if (textRef.current) observer.observe(textRef.current);
    return () => {
      observer.disconnect();
      engine.dispose();
    };
  // A missing script can gain a canvas only when the page is remounted with a script ID.
  }, [engine]);

  return { engine, playback, viewportRef, scrollRef, textRef };
}
