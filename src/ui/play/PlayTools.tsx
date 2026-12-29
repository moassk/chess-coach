import type { Drawing } from './useDrawing';
import { SmallButton } from '../components/Button';
import { ArrowIcon } from '../components/icons';
import './play-tools.css';

/** ما على الرقعة أثناء المباراة غير اللعب نفسه. */
export interface Table {
  drawing: Drawing;
}

/** زر «أسهم» في سطر «أنت». */
export function PlayTools({ drawing }: Table) {
  return (
    <div className="play-tools">
      <button
        type="button"
        className="arrows-button"
        aria-pressed={drawing.isOn}
        onClick={drawing.toggle}
      >
        <ArrowIcon />
        أسهم
      </button>
    </div>
  );
}

const SURE = 'القطع ما تتحرك وأنت ترسم.';

function CountText({ last }: { last: Drawing['last'] }) {
  // سهم أصفر من مربع فاضي: لا هو لك ولا له
  if (!last || last.mine + last.his === 0) return <>اسحب من مربع لمربع، أو اضغط الاثنين.</>;
  return (
    <>
      على <bdi dir="ltr">{last.square}</bdi>: <b className="is-mine">لك {last.mine}</b>، و
      <b className="is-his">له {last.his}</b>.
    </>
  );
}

/** وهو يرسم: كم سهم له وعليه، و«امسح». على الجوال مكان آخر النقلات، وعلى الكمبيوتر تحت المدرب. */
export function PlayNotice({ drawing }: Table) {
  if (!drawing.isOn) return null;
  return (
    <div className="play-notice play-notice--draw" role="status">
      <p>
        <CountText last={drawing.last} />
        <small>{SURE}</small>
      </p>
      <SmallButton disabled={drawing.isEmpty} onClick={drawing.clear}>
        امسح
      </SmallButton>
    </div>
  );
}
