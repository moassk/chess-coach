import { SmallButton } from '../components/Button';
import { CloseButton } from '../components/TopBar';
import { navigate } from '../router';

interface ResultHeaderProps {
  title: string;
  /** عدد النقلات والوضع */
  note: string;
  copy: () => void;
  copyText: string;
}

/** أعلى شاشة النتيجة: «خروج» للرئيسية، والنتيجة، و«نسخ المباراة» على الجوال. */
export function ResultHeader({ title, note, copy, copyText }: ResultHeaderProps) {
  return (
    <header className="result-header">
      <CloseButton label="خروج" onClick={() => navigate('/')} />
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
