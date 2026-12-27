import { useEffect, useRef, type PointerEvent } from 'react';
import { clamp } from '../lib/scrollMath';
import './display.css';

interface Props {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step: number;
  min: number;
  max: number;
  displayValue?: string;
}

export default function StepperControl(props: Props) {
  const { label, value, min, max, displayValue } = props;
  const current = useRef(props);
  const nextValue = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const repeated = useRef(false);

  useEffect(() => {
    current.current = props;
    nextValue.current = props.value;
  }, [props]);

  const stop = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);

  const change = (direction: number) => {
    const { onChange, step, min, max } = current.current;
    const next = clamp(Number((nextValue.current + direction * step).toFixed(6)), min, max);
    if (next === nextValue.current) return false;
    nextValue.current = next;
    onChange(next);
    return next > min && next < max;
  };

  const start = (event: PointerEvent<HTMLButtonElement>, direction: number) => {
    if (!event.isPrimary || event.button !== 0) return;
    stop();
    repeated.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    const repeat = () => {
      repeated.current = true;
      if (change(direction)) timer.current = setTimeout(repeat, 100);
    };
    timer.current = setTimeout(repeat, 400);
  };

  const button = (direction: number) => (
    <button
      type="button"
      aria-label={`${direction < 0 ? 'Decrease' : 'Increase'} ${label.toLowerCase()}`}
      disabled={direction < 0 ? value <= min : value >= max}
      onPointerDown={(event) => start(event, direction)}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        if (!repeated.current || event.detail === 0) change(direction);
      }}
    >{direction < 0 ? '−' : '+'}</button>
  );

  return (
    <div className="prompter-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="prompter-stepper-buttons">
        {button(-1)}
        <output>{displayValue ?? value}</output>
        {button(1)}
      </div>
    </div>
  );
}
