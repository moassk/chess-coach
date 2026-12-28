import { ChevronDownIcon } from './icons';

export interface Option<T> {
  value: T;
  text: string;
}

interface SelectProps<T> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}

/** قائمة اختيار في سطر من الإعدادات. */
export function Select<T extends string | number>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <span className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => {
          const chosen = options.find((option) => String(option.value) === event.target.value);
          if (chosen) onChange(chosen.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
      <ChevronDownIcon />
    </span>
  );
}
