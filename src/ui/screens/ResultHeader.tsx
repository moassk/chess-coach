import { SmallButton } from '../components/Button';
import { CloseButton } from '../components/TopBar';

interface ResultHeaderProps {
  title: string;
  /** عدد النقلات والوضع */
  note: string;
  copy: () => void;
  copyText: string;
  onExit: () => void;
}

/** أعلى شاشة النتيجة: «خروج»، والنتيجة، و«نسخ المباراة» على الجوال. */
export function ResultHeader({ title, note, copy, copyText, onExit }: ResultHeaderProps) {
  return (
    <header className="result-header">
      <CloseButton label="خروج" onClick={onExit} />
      <div className="result-title">
        <h1>{title}</h1>
        <p>{note}</p>
      </div>
      <SmallButton className="result-copy" onClick={copy} aria-live="polite">
        {copyText}
      </SmallButton>
    </header>
  );
}
