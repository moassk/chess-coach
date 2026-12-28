import type { Color } from '../../engine/game';
import { Scene } from '../../engine/scene';
import type { PositionLines } from '../../engine/stockfish/lines';
import type { CoachId } from '../coaches';
import type { RealReview } from '../gameReview';
import { passPosition } from '../hisMove';
import { threatenedPieces } from '../threats';

/**
 * تحليل «لو مرّرت دورك» لبعض مواقفك، برقم الموقف. به يؤكد المحرك التهديد، كما في التدريب.
 * الموقف رقم i هو بعد i نقلة.
 */
export type Passes = Readonly<Record<number, PositionLines>>;

/** كل ما يحتاجه المدرب ليراجع مباراة. */
export interface TalkGame {
  review: RealReview;
  lines: readonly PositionLines[];
  passes: Passes;
  player: Color;
  coachId: CoachId;
}

/** جملة، والمربعات التي تتلوّن معها. */
export interface Say {
  text: string;
  focus: readonly string[];
}
export const say = (text: string, focus: readonly string[] = []): Say => ({ text, focus });

interface PlayedMove {
  fenBefore: string;
  fenAfter: string;
  uci: string;
}

/**
 * FEN الذي يُحلَّل «لو مرّرت دورك» بعد نقلة خصمك هذه، أو null إذا لا نحتاجه: يحتاجه إذا كانت لك قطعة
 * مهددة، أو كانت نقلته بلا سبب ظاهر. تهديد الكش مات تثبته الرقعة، فلا يحتاجه. yours نقلتك التي قبلها.
 */
export function passNeededAfter(his: PlayedMove, yours: PlayedMove | null): string | null {
  const position = new Scene(his.fenAfter);
  const idle = position.pass();
  if (!idle || idle.matesInOne) return null;
  const needed = threatenedPieces(position).length > 0 || passPosition({ ...his, yours }) !== null;
  return needed ? idle.fen : null;
}
