import { useId, type CSSProperties } from 'react';
import type { CoachId } from '../../coach/coaches';
import { STRENGTH, strengthText } from '../../coach/strength';
import { useAppState } from '../state';
import './slider.css';

export function StrengthSlider({ coachId, label }: { coachId: CoachId; label: string }) {
  const id = useId();
  const { strengthOf, setStrength } = useAppState();
  const { value, auto } = strengthOf(coachId);
  const text = strengthText(value, auto);
  const ratio = (value - STRENGTH.min) / (STRENGTH.max - STRENGTH.min);
  return (
    <div className="strength">
      <label htmlFor={id}>{label}</label>
      <span className="slider" style={{ '--ratio': ratio } as CSSProperties}>
        <span className="slider-track" />
        <input
          id={id}
          type="range"
          min={STRENGTH.min}
          max={STRENGTH.max}
          step={STRENGTH.step}
          value={value}
          aria-valuetext={text}
          onChange={(event) => setStrength(coachId, Number(event.target.value))}
        />
      </span>
      <output className="strength-value" htmlFor={id}>
        {text}
      </output>
    </div>
  );
}
