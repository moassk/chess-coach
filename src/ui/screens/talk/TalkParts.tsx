import type { ShowStep, TalkSide } from '../../../coach/talk/showMe';
import { describeApart, describeMove } from '../../../coach/moves';
import { Button } from '../../components/Button';
import { FirstIcon, LastIcon, NextIcon, PlayIcon, PreviousIcon } from '../../components/icons';

/** «90% ← 47%»: فرصتك قبل النقلة وبعدها، رقمًا لا جملة. after فاضي مع الأفضل: تبقى كما هي. */
export function Chance({ before, after }: { before: number; after: number | null }) {
  const from = `${Math.round(before)}%`;
  const to = after === null ? null : `${Math.round(after)}%`;
  return (
    <span className="talk-chance" aria-label={to ? `فرصتك كانت ${from} وصارت ${to}` : `فرصتك ${from}`}>
      <span className="talk-chance-name">فرصتك </span>
      {to ? `${from} ← ${to}` : from}
    </span>
  );
}

interface CardMove {
  san: string;
  uci: string;
}

interface CardsProps {
  played: CardMove;
  /** null: قبل الجواب، أو لعبت الأفضل نفسها */
  best: CardMove | null;
  /** فرقها عن الأفضل أقل من 5% */
  second: CardMove | null;
}

/** «لعبت» و«الأفضل» و«ثاني أفضل»، على الكمبيوتر فقط. */
export function TalkCards({ played, best, second }: CardsProps) {
  const cards = [
    { kind: 'played', title: 'لعبت', move: played, near: best },
    { kind: 'best', title: 'الأفضل', move: best, near: played },
    { kind: 'second', title: 'ثاني أفضل', move: second, near: best ?? played },
  ];
  return (
    <div className="talk-cards">
      {cards.map(
        ({ kind, title, move, near }) =>
          move && (
            <div key={kind} className={`talk-card talk-card--${kind}`}>
              <span className="talk-card-text">
                {title}
                <strong>{near ? describeApart(move.san, move.uci, near.san) : describeMove(move.san)}</strong>
              </span>
            </div>
          ),
      )}
    </div>
  );
}

interface SidesProps {
  /** null: لا جهة ثانية، لأنك لعبت الأفضل */
  side: TalkSide | null;
  onSide: (side: TalkSide) => void;
  /** null: لا يوجد خط يمشي معه */
  onShow: (() => void) | null;
}

/** المبدّل «لعبت | الأفضل»، وجنبه «ورّني وش يصير». */
export function TalkSides({ side, onSide, onShow }: SidesProps) {
  const sides: [TalkSide, string][] = [
    ['played', 'لعبت'],
    ['best', 'الأفضل'],
  ];
  return (
    <div className="talk-tools">
      {side && (
        <div className="segments talk-sides" role="group" aria-label="أي نقلة تشوف">
          {sides.map(([name, text]) => (
            <button key={name} type="button" aria-pressed={side === name} onClick={() => onSide(name)}>
              {text}
            </button>
          ))}
        </div>
      )}
      {onShow && (
        <Button className="talk-show" onClick={onShow}>
          <PlayIcon />
          ورّني وش يصير
        </Button>
      )}
    </div>
  );
}

/** خطوات «ورّني وش يصير» مكان المبدّل. الضغط ينقل لها. */
export function ShowSteps({ steps, at, onPick }: { steps: readonly ShowStep[]; at: number; onPick: (i: number) => void }) {
  return (
    <div className="talk-tools talk-steps" role="group" aria-label="وش يصير">
      {steps.map(({ uci, short }, i) => (
        <button key={`${i}${uci}`} type="button" aria-current={i === at ? 'step' : undefined} onClick={() => onPick(i)}>
          {short}
        </button>
      ))}
    </div>
  );
}

export interface Moves {
  first: (() => void) | null;
  previous: (() => void) | null;
  next: (() => void) | null;
  last: (() => void) | null;
}

/** أزرار التنقل الأربعة على الكمبيوتر، بترتيبها من اليمين. null: لا شيء في هذا الاتجاه. */
export function MoveButtons({ first, previous, next, last }: Moves) {
  const all = [
    ['أول المباراة', first, <FirstIcon key="first" />],
    ['النقلة السابقة', previous, <PreviousIcon key="previous" />],
    ['النقلة التالية', next, <NextIcon key="next" />],
    ['آخر المباراة', last, <LastIcon key="last" />],
  ] as const;
  return (
    <div className="move-buttons">
      {all.map(([label, go, icon]) => (
        <button
          key={label}
          type="button"
          className="square-button"
          aria-label={label}
          disabled={!go}
          onClick={() => go?.()}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}

/** شريط التقييم الملاصق للرقعة، على الكمبيوتر. لونك من تحت، وارتفاعه فرصتك. */
export function EvalBar({ chance, color }: { chance: number; color: 'w' | 'b' }) {
  const height = `${Math.round(chance)}%`;
  return (
    <div className={`eval-bar eval-bar--${color}`} role="img" aria-label={`التقييم: فرصتك ${height}`}>
      <i style={{ height }} />
    </div>
  );
}
