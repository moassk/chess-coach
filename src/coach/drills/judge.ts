import { Scene } from '../../engine/scene';
import type { PositionLines } from '../../engine/stockfish/lines';
import { hasMateInOne, judgeMove } from '../classify';

/** unknown: المحرك لم يجب، وليست في التحليل المحفوظ. لا تُحسب عليك. */
export type DrillVerdict = 'right' | 'wrong' | 'unknown';

/** النقلة ثاني أفضل المحفوظ: رد الخصم من خطها نفسه، فلا نحتاج المحرك. */
function savedAfter(uci: string, before: PositionLines): PositionLines | null {
  const line = before.find(({ pv }) => pv[0] === uci);
  if (!line || line.pv.length < 2) return null;
  const { score, pv } = line;
  return [{ score: 'mate' in score ? { mate: -score.mate } : { cp: -score.cp }, pv: pv.slice(1) }];
}

/** هل يكفي التحليل المحفوظ للحكم، بلا محرك. */
export const isKnown = (fen: string, uci: string, before: PositionLines, played: readonly string[]): boolean =>
  judgeAnswer({ fen, uci, before, after: null, played }) !== 'unknown';

/**
 * الجواب صحيح إذا كان فرقه عن الأفضل أقل من 5%، بحكم المراجعة نفسه. ومع كش مات في نقلة: أي كش مات في نقلة.
 * played ما لعبته في الموقف نفسه من قبل: غلط دائمًا. after تحليل الموقف بعد الجواب، أو null.
 */
export function judgeAnswer(input: {
  fen: string;
  uci: string;
  before: PositionLines;
  after: PositionLines | null;
  played: readonly string[];
}): DrillVerdict {
  const { fen, uci, before, played } = input;
  const next = new Scene(fen).after(uci);
  if (!next) throw new Error(`نقلة غير قانونية: ${uci} في ${fen}`);
  if (next.isCheckmate) return 'right';
  if (hasMateInOne(fen, before) || played.includes(uci)) return 'wrong';
  if (uci === before[0]?.pv[0]) return 'right';
  if (next.isStalemate) return judgeMove({ fenBefore: fen, uci, before, after: [] }).good ? 'right' : 'wrong';
  const after = input.after?.length ? input.after : savedAfter(uci, before);
  if (!after) return 'unknown';
  return judgeMove({ fenBefore: fen, uci, before, after }).good ? 'right' : 'wrong';
}
