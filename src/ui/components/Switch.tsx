import './switch.css';

interface SwitchProps {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}

/** مفتاح تشغيل وإطفاء، ومساحة لمسه 44. */
export function Switch({ label, on, onChange }: SwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}>
      <span className="switch-track">
        <span className="switch-knob" />
      </span>
    </button>
  );
}
