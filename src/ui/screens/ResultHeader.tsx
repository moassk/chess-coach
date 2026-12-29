import { SmallButton } from '../components/Button';
import { CloseButton } from '../components/TopBar';
import './result-points.css';

interface ResultHeaderProps {
  title: string;
  /** عدد النقلات والوضع */
  note: string;
  /** المصنفة فقط: نقاطك بعدها وكم تغيّرت */
  points?: string | undefined;
  /** أول 10 مصنفات: ليش تتحرك نقاطك كثير */
  unsettled?: string | null | undefined;
  copy: () => void;
  copyText: string;
  onExit: () => void;
}

/** أعلى شاشة النتيجة: «خروج»، والنتيجة، و«نسخ المباراة» على الجوال. */
export function ResultHeader(props: ResultHeaderProps) {
  const { title, note, points, unsettled, copy, copyText, onExit } = props;
  return (
    <header className="result-header">
      <CloseButton label="خروج" onClick={onExit} />
      <div className="result-title">
        <h1>{title}</h1>
        <p>{note}</p>
        {points && <p className="result-points">{points}</p>}
        {unsettled && <p className="result-unsettled">{unsettled}</p>}
      </div>
      <SmallButton className="result-copy" onClick={copy} aria-live="polite">
        {copyText}
      </SmallButton>
    </header>
  );
}
