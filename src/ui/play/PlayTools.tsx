import type { Browse } from './useBrowse';
import type { Drawing } from './useDrawing';
import { SmallButton } from '../components/Button';
import { ArrowIcon } from '../components/icons';
import { MoveButtons } from '../components/MoveButtons';
import './play-tools.css';

/** ما على الرقعة أثناء المباراة غير اللعب نفسه: الرسم، والتفرج. */
export interface Table {
  drawing: Drawing;
  browse: Browse;
}

/** زر «أسهم». */
export function ArrowsButton({ drawing }: Pick<Table, 'drawing'>) {
  return (
    <button type="button" className="arrows-button" aria-pressed={drawing.isOn} onClick={drawing.toggle}>
      <ArrowIcon />
      أسهم
    </button>
  );
}

/** أزرار سطر «أنت»: السابقة والتالية، و«أسهم». */
export function PlayTools({ drawing, browse }: Table) {
  return (
    <div className="play-tools">
      <MoveButtons {...browse.moves} />
      <ArrowsButton drawing={drawing} />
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

/** كم سهم على المربع، و«امسح». */
export function DrawNotice({ drawing }: Pick<Table, 'drawing'>) {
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

/**
 * المكان الواحد لما يفعله اللاعب بالرقعة: يتفرج على نقلة قديمة، أو يرسم. null: لا هذا ولا ذاك.
 * على الجوال مكان آخر النقلات، وعلى الكمبيوتر تحت المدرب.
 */
export function PlayNotice({ drawing, browse, opponent }: Table & { opponent: string }) {
  const { shown, hasReply, back } = browse;
  if (shown) {
    const number = Math.ceil(shown.ply / 2);
    const whose = shown.isYours ? 'نقلتك' : `نقلة ${opponent}`;
    return (
      <div className="play-notice play-notice--browse" role="status">
        <p>
          {shown.san ? (
            <>
              تتفرج على {whose} {number}: <bdi dir="ltr">{shown.san}</bdi>
            </>
          ) : (
            'تتفرج على بداية المباراة'
          )}
          <small>المباراة واقفة مكانها.</small>
        </p>
        <SmallButton onClick={back}>{hasReply ? 'رد عليك، ارجع للمباراة' : 'ارجع للمباراة'}</SmallButton>
      </div>
    );
  }
  return drawing.isOn ? <DrawNotice drawing={drawing} /> : null;
}
