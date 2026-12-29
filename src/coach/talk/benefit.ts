import type { Scene, ScenePiece } from '../../engine/scene';
import { valueOf } from '../../engine/scene';
import type { EngineLine } from '../../engine/stockfish/lines';
import { provenMate } from '../explain';
import { PIECE, REAL_GAIN } from '../facts';
import { benefitsOf } from '../improve';
import { isFirstMove } from '../hisMove';
import { mateThreats, threatenedPieces } from '../threats';
import { castled } from '../yourMove';

/** فائدة نقلة، مثبتة على الرقعة أو في خط المحرك. القطع في مكانها بعد النقلة. */
export type MoveBenefit =
  /** كش مات في هذا العدد من النقلات */
  | { kind: 'mate'; moves: number }
  | { kind: 'promotes' }
  /** free: ما يقدر يرد. back: رد على أكله. even: التبادل متكافئ أو أكثر */
  | { kind: 'takes'; target: ScenePiece; how: 'free' | 'back' | 'wins' | 'even' }
  /** كانت تُؤكل بخسارة. moved: هي التي تحركت */
  | { kind: 'saves'; piece: ScenePiece; moved: boolean }
  /** كان خصمه يهدد بكش مات في نقلة، والآن لا نقلة عنده تعطيه */
  | { kind: 'stops-mate' }
  /** صار يهدد بكش مات في نقلة */
  | { kind: 'threatens-mate' }
  /** صار يقدر يكسبها إذا لم يرد */
  | { kind: 'threatens'; target: ScenePiece }
  | { kind: 'checks' }
  | { kind: 'castles' }
  | { kind: 'open-file' }
  | { kind: 'develops' }
  | { kind: 'protects'; piece: ScenePiece }
  | { kind: 'more-moves'; before: number; after: number };

/** ياخذ قطعة ويكسب. أوضح من «وقفت المات» و«أنقذت قطعتك»، ولو أخذ القطعة التي تهدد. */
export const winsPiece = (benefit: MoveBenefit): boolean =>
  benefit.kind === 'takes' && /free|wins/.test(benefit.how) && valueOf(benefit.target) >= PIECE;

/** أهم فائدة أولًا. كلها من جهة صاحب الدور في before. */
export function moveBenefits(
  before: Scene,
  uci: string,
  line: EngineLine | null,
  /** مربع أكل عليه الخصم للتو */
  takenOn: string | null = null,
): MoveBenefit[] {
  const after = before.after(uci);
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const piece = before.at(from);
  if (!after || !piece) return [];
  if (after.isCheckmate) return [{ kind: 'mate', moves: 1 }];
  const taken = takes(before, after, uci, takenOn);
  const found: (MoveBenefit | null)[] = [
    mateBenefit(before, uci, line),
    taken && winsPiece(taken) ? taken : null,
    mateThreats(before).length > 0 && !after.matesInOne ? { kind: 'stops-mate' } : null,
    uci.length > 4 && after.capturers(to).length === 0 ? { kind: 'promotes' } : null,
    taken,
    saves(before, after, uci),
    after.exchange(to) === 0 && !before.matesInOne && mateThreats(after).length > 0
      ? { kind: 'threatens-mate' }
      : null,
    threatens(before, after, piece, to),
    after.isCheck ? { kind: 'checks' } : null,
    castled(before, after, uci) ? { kind: 'castles' } : null,
    isFirstMove(piece, from) ? { kind: 'develops' } : null,
    ...quietBenefits(before, after, piece, to),
  ];
  return found.filter((benefit) => benefit !== null);
}

function mateBenefit(before: Scene, uci: string, line: EngineLine | null): MoveBenefit | null {
  if (line?.pv[0] !== uci) return null;
  const moves = provenMate(before, line);
  return moves === null ? null : { kind: 'mate', moves };
}

function takes(before: Scene, after: Scene, uci: string, takenOn: string | null): MoveBenefit | null {
  const target = before.captured(uci);
  if (!target) return null;
  const to = uci.slice(2, 4);
  // ما يرجع لخصمك على المربع نفسه
  const cost = after.exchange(to);
  const net = valueOf(target) - cost;
  if (net < 0) return null;
  if (takenOn === target.square) return { kind: 'takes', target, how: 'back' };
  if (after.capturers(to).length === 0) return { kind: 'takes', target, how: 'free' };
  return { kind: 'takes', target, how: net >= REAL_GAIN ? 'wins' : 'even' };
}

function saves(before: Scene, after: Scene, uci: string): MoveBenefit | null {
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  for (const { piece: threatened } of threatenedPieces(before)) {
    const moved = threatened.square === from;
    const piece = after.at(moved ? to : threatened.square);
    if (piece?.kind !== threatened.kind || after.exchange(piece.square) > 0) continue;
    return { kind: 'saves', piece, moved };
  }
  return null;
}

/** قطعة له لم تكن مهددة، والآن القطعة التي تحركت تقدر تاخذها وتكسب. المربوطة لا تُحسب. */
function threatens(before: Scene, after: Scene, piece: ScenePiece, to: string): MoveBenefit | null {
  const mine = after.pass();
  if (!mine) return null;
  const [target] = mine
    .pieces(after.turn)
    .filter(({ kind }) => kind !== 'k')
    .filter((one) => valueOf(one) >= PIECE)
    .filter(({ square }) => mine.capturers(square).some((taker) => taker.square === to))
    .filter(({ square }) => mine.exchange(square) >= REAL_GAIN && before.exchange(square) < REAL_GAIN);
  // قطعة تنوكل هي نفسها ليست مهدِّدة
  if (!target || after.exchange(to) > 0 || piece.kind === 'k') return null;
  return { kind: 'threatens', target };
}

/** فوائد النقلة الهادية نفسها التي يقبلها السؤال الثالث في «وش أسوي؟». */
function quietBenefits(before: Scene, after: Scene, piece: ScenePiece, to: string): MoveBenefit[] {
  if (piece.kind === 'k' || piece.kind === 'p' || after.exchange(to) > 0 || after.isCheck) return [];
  return benefitsOf(before, after, piece, to).flatMap((benefit): MoveBenefit[] => {
    switch (benefit.kind) {
      case 'open-file':
        return [{ kind: 'open-file' }];
      case 'protects':
        return benefit.alone ? [{ kind: 'protects', piece: benefit.piece }] : [];
      case 'more-moves':
        return benefit.after - benefit.before >= 3 ? [benefit] : [];
      // «طلعت من مكانها الأول» لا تعني فائدة لقلعة راحت إلى b1
      case 'leaves-home':
        return [];
    }
  });
}
