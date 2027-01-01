import type { CSSProperties } from 'react';
import { FILES, parseFen, squarePosition, type BoardSquare } from '../../engine/fen';
import type { Step } from '../../engine/game';
import type { MoveLabel } from '../../coach/moves';
import { MoveBadge } from '../components/MoveBadge';
import { arrowPoints } from './arrow';
import { Piece } from './Piece';
import { PIECE_NAMES } from './pieceNames';
import type { ArrowCount } from './arrowCounts';
import { useDrag, type BoardInput } from './useDrag';
import { useDraw, type BoardDraw } from './useDraw';
import './board.css';

export interface BoardArrow {
  from: string;
  to: string;
  /**
   * المراجعة: played ما لُعب، وbest الأفضل ونقلاتك بعده، وhis نقلات المدرب.
   * رسم اللاعب: mine من قطعته، وhis من قطعة خصمه، وempty من مربع فاضي.
   */
  kind: 'played' | 'best' | 'his' | 'mine' | 'empty';
  /** يُرسم الآن */
  isDraft?: boolean;
}

/** شارة التصنيف على زاوية مربع الوصول. */
export interface BoardBadge {
  square: string;
  label: MoveLabel;
}

export interface BoardTarget {
  square: string;
  capture: boolean;
}

export interface BoardProps {
  fen: string;
  /** مربعا آخر نقلة */
  last?: readonly [from: string, to: string] | undefined;
  /** المربعات المهددة، حولها إطار أحمر */
  focus?: readonly string[];
  arrows?: readonly BoardArrow[];
  badge?: BoardBadge | null;
  /** الأرقام والحروف حول الرقعة */
  coordinates?: boolean;
  /** اللاعب بالأسود: h8 أسفل اليسار */
  flipped?: boolean;
  /** مربع الملك إذا كان في كش */
  check?: string | null;
  selected?: string | null;
  /** «لمّح لي»: القطعة التي تتحرك */
  hint?: string | null;
  /** المربعات القانونية للقطعة المختارة */
  targets?: readonly BoardTarget[];
  /** قطع تنزلق إلى مكانها. key جديد يعني حركة جديدة */
  slide?: { key: string; steps: readonly Step[] } | null;
  /** إذا موجود تصير الرقعة تفاعلية */
  input?: BoardInput | undefined;
  /** رسم الأسهم. بدونه لا رسم على هذه الرقعة */
  draw?: BoardDraw | undefined;
  /** «1 : 2» جنب مربع وصله أكثر من سهم */
  counts?: readonly ArrowCount[];
  /** مربعات ظللها اللاعب */
  marks?: readonly string[];
  /** «القطع غير المحمية»: بلا حماية، وستضيع */
  tints?: { loose: readonly string[]; falling: readonly string[] } | null;
  /** إطار: browse يتفرج على نقلة قديمة، وtrial يجرّب نقلات ليست في المباراة */
  frame?: 'browse' | 'trial' | null;
}

function squareLabel({ name, piece }: BoardSquare): string {
  if (!piece) return name;
  return `${name}، ${PIECE_NAMES[piece.kind]} ${piece.white ? 'أبيض' : 'أسود'}`;
}

/** من أين تنزلق القطعة، بعدد المربعات كما تظهر على الشاشة. */
function slideOffset({ from, to }: Step, flipped: boolean) {
  const start = squarePosition(from);
  const end = squarePosition(to);
  const side = flipped ? -1 : 1;
  return { columns: (start.file - end.file) * side, rows: (start.row - end.row) * side };
}

/** زاوية المربع بالنسبة للرقعة، كما تظهر على الشاشة. */
function cornerOf(square: string, flipped: boolean): CSSProperties {
  const { file, row } = squarePosition(square);
  const [column, line] = flipped ? [7 - file, 7 - row] : [file, row];
  return { '--corner-x': `${(column + 1) * 12.5}%`, '--corner-y': `${line * 12.5}%` } as CSSProperties;
}

/** الرقعة الوحيدة في التطبيق. اتجاهها LTR دائمًا، وللأبيض a1 أسفل اليسار. */
export function Board({
  fen,
  last,
  focus = [],
  arrows = [],
  badge = null,
  coordinates = true,
  flipped = false,
  check = null,
  selected = null,
  hint = null,
  targets = [],
  slide = null,
  input,
  draw,
  counts = [],
  marks = [],
  tints = null,
  frame = null,
}: BoardProps) {
  const { draft, handlers } = useDraw(draw, useDrag(input));
  const drawn: readonly BoardArrow[] =
    draft && draw ? [...arrows, { ...draft, kind: draw.kindOf(draft.from), isDraft: true }] : arrows;
  const squares = parseFen(fen);
  if (flipped) squares.reverse();

  const renderSquare = (square: BoardSquare, index: number) => {
    const { name, piece } = square;
    const target = targets.find((candidate) => candidate.square === name);
    const step = slide?.steps.find((candidate) => candidate.to === name);
    const classes = [
      'square',
      square.dark ? 'square--dark' : 'square--light',
      last?.includes(name) && 'square--last',
      tints?.loose.includes(name) && 'square--loose',
      tints?.falling.includes(name) && 'square--falling',
      name === selected && 'square--selected',
      name === hint && 'square--hint',
      name === check && 'square--check',
      marks.includes(name) && 'square--marked',
      focus.includes(name) && 'square--focus',
      target && (target.capture ? 'square--capture' : 'square--target'),
      step && 'square--sliding',
    ];
    const Tag = input ? 'button' : 'div';
    const props = input && {
      type: 'button' as const,
      'aria-label': squareLabel(square),
      'aria-pressed': name === selected,
      onClick: () => input.onTap(name),
    };
    return (
      <Tag key={name} className={classes.filter(Boolean).join(' ')} data-square={name} {...props}>
        {coordinates && index % 8 === 0 && <span className="square-rank">{name.charAt(1)}</span>}
        {piece && (
          <Piece
            key={step ? slide?.key : 'still'}
            {...piece}
            slideFrom={step && slideOffset(step, flipped)}
          />
        )}
        {coordinates && index >= 56 && <span className="square-file">{FILES[square.file]}</span>}
      </Tag>
    );
  };

  return (
    <div
      className={`board ${input || draw ? 'board--live' : ''} ${frame ? `board--framed board--${frame}` : ''}`}
      dir="ltr"
      role={input ? 'group' : 'img'}
      aria-label="رقعة الشطرنج"
      data-fen={fen}
      {...handlers}
    >
      {squares.map(renderSquare)}
      {drawn.length > 0 && (
        <svg className={`board-arrows ${flipped ? 'is-flipped' : ''}`} viewBox="0 0 8 8">
          {drawn.map(({ from, to, kind, isDraft }) => (
            <polygon
              key={`${from}${to}${kind}${isDraft ? '-draft' : ''}`}
              className={`arrow arrow--${kind} ${isDraft ? 'arrow--draft' : ''}`}
              points={arrowPoints(from, to)}
            />
          ))}
        </svg>
      )}
      {counts.map(({ square, mine, his, at }) => (
        <span
          key={square}
          className="arrow-count"
          data-count={square}
          data-at={at}
          style={cornerOf(at, flipped)}
          aria-label={`على ${square}: لك ${mine}، وله ${his}`}
        >
          <b className="is-mine">{mine}</b>:<b className="is-his">{his}</b>
        </span>
      ))}
      {badge && (
        <span className="board-badge" data-badge={badge.square} style={cornerOf(badge.square, flipped)}>
          <MoveBadge label={badge.label} size="board" />
        </span>
      )}
    </div>
  );
}
