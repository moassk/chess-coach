import { Scene } from '../../engine/scene';
import type { PositionLines, Score, SearchLimit } from '../../engine/stockfish/lines';
import { hasMateInOne, judgeMove } from '../classify';
import { LIMITS } from '../limits';

/** unknown: المحرك لم يجب، وليست في التحليل المحفوظ. لا تُحسب عليك. */
export type DrillVerdict = 'right' | 'wrong' | 'unknown';

const opposite = (score: Score): Score => ('mate' in score ? { mate: -score.mate } : { cp: -score.cp });

/** النقلة في التحليل المحفوظ: رد الخصم من خطها نفسه، فلا نحتاج المحرك. */
export function savedAfter(uci: string, before: PositionLines): PositionLines | null {
  const line = before.find(({ pv }) => pv[0] === uci);
  return line ? [{ score: opposite(line.score), pv: line.pv.slice(1) }] : null;
}

/** بعدها الحكم السريع يكفي: حتى الأعمق لا يغيّر فرقًا بهذا الحجم. */
const DOUBTFUL = { from: LIMITS.weak, to: 15 } as const;
/**
 * حساب ثانٍ أعمق للأفضل ولجوابك، بالعمق نفسه. السقف بعدد المواقف حتى لا يطول: موقفان، وكل واحد أقل من ثانية.
 */
export const DEEPER_LIMIT: SearchLimit = { depth: 18, lines: 1, nodes: 500_000 };
/** أقصى ما ننتظره للاثنين. بعدها يبقى الحكم السريع */
export const DEEPER_WAIT_MS = 2000;

interface Answered {
  fen: string;
  uci: string;
  before: PositionLines;
  after: PositionLines | null;
  played: readonly string[];
}

/** رفضها الحكم السريع وفرقها قريب: عمقه قد يظلمها. ليست نقلة المباراة، ولا موقف كش مات في نقلة. */
export function isDoubtful(input: Answered): boolean {
  const { fen, uci, before, played } = input;
  if (judgeAnswer(input) !== 'wrong' || played.includes(uci) || hasMateInOne(fen, before)) return false;
  const after = input.after?.length ? input.after : savedAfter(uci, before);
  if (!after?.length) return false;
  const { loss } = judgeMove({ fenBefore: fen, uci, before, after });
  return loss >= DOUBTFUL.from && loss <= DOUBTFUL.to;
}

/** يحكم من جديد بتحليل الموقفين بعد الأفضل وبعد جوابك، بالعمق نفسه وبالقاعدة نفسها. */
export function judgeDeeper({ fen, uci, before }: Answered, afterBest: PositionLines, after: PositionLines): DrillVerdict {
  const best = before[0]?.pv[0];
  const [reply] = afterBest;
  if (!best || !reply || after.length === 0) return 'wrong';
  const deeper: PositionLines = [{ score: opposite(reply.score), pv: [best, ...reply.pv] }];
  return judgeMove({ fenBefore: fen, uci, before: deeper, after }).good ? 'right' : 'wrong';
}

/** هل يكفي التحليل المحفوظ للحكم، بلا محرك. */
export const isKnown = (fen: string, uci: string, before: PositionLines, played: readonly string[]): boolean =>
  judgeAnswer({ fen, uci, before, after: null, played }) !== 'unknown';

/**
 * الجواب صحيح إذا كان فرقه عن الأفضل أقل من 5%، بحكم المراجعة نفسه. ومع كش مات في نقلة: أي كش مات في نقلة.
 * played ما لعبته في الموقف نفسه من قبل: غلط دائمًا. after تحليل الموقف بعد الجواب، أو null.
 */
export function judgeAnswer(input: Answered): DrillVerdict {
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
