import type { Maia } from './maia/client';
import { moveEvidence } from './maia/levels';
import { opponentElos } from './pick';
import { replay } from './replay';
import type { AnalysisEngine } from './stockfish/uci';

/** 40 نقلة من مباراة بين Maia وMaia، وآخرها كش مات من الأبيض. مواقفها من الافتتاح إلى النهاية. */
export const SPEED_GAME: readonly string[] = (
  'e2e4 d7d5 b1c3 c7c6 e4d5 c6d5 g1f3 e7e6 d2d4 b8c6 f1b5 e6e5 d4e5 a7a6 b5a4 c8d7 c3d5 b7b5 c1g5 ' +
  'f7f6 d5f6 g7f6 a4b3 f6g5 d1e2 a6a5 e2b5 g5g4 f3d2 c6e5 b5e5 f8e7 e5h8 e7f6 h8g8 e8e7 e1c1 d8g8 ' +
  'd2e4 a5a4 e4c5 a4b3 c5d7 b3a2 d1e1 e7d8 d7f6 a2a1q c1d2 g8g6 e1a1 g6f6 a1a8 d8c7 a8a7 c7d6 ' +
  'a7a6 d6e7 a6a7 e7d6 h1e1 g4g3 a7a6 d6d7 a6f6 g3h2 e1h1 d7c7 h1h2 h7h6 f6h6 c7b7 h2h3 b7a7 h3g3 ' +
  'a7b7 g3g7 b7b8 h6h8'
).split(' ');

/** كل كم نقلة نقيس الخصم والتحليل معًا. عدد زوجي ناقص واحد: بعد نقلة الأبيض، والدور للخصم. */
const PAIR_EVERY = 4;
/** كم نقلة نقيس عليها القوة، كل 8 نقلات واحدة */
const LEVEL_EVERY = 8;

export interface Times {
  count: number;
  /** نصف القياسات في هذا الزمن أو أقل، بالمللي ثانية */
  half: number;
  most: number;
  slowest: number;
  total: number;
  /** كم قياسًا تجاوز نص ثانية، وثانية */
  overHalfSecond: number;
  overSecond: number;
}

export function summarizeTimes(times: readonly number[]): Times {
  const sorted = [...times].sort((a, b) => a - b);
  /** أصغر زمن يغطي هذه النسبة من القياسات */
  const covering = (share: number) => sorted[Math.ceil(sorted.length * share) - 1] ?? 0;
  return {
    count: sorted.length,
    half: covering(0.5),
    most: covering(0.95),
    slowest: covering(1),
    total: sorted.reduce((sum, time) => sum + time, 0),
    overHalfSecond: sorted.filter((time) => time > 500).length,
    overSecond: sorted.filter((time) => time > 1000).length,
  };
}

export interface SpeedReport {
  /** تحليل كل مواقف المباراة وحدها */
  analysis: Times;
  /** من نقلتك إلى أن يعرف المدرب رأيه: رد Maia، ثم تحليل الموقف نفسه */
  withReply: Times;
  /** قياس قوة اللاعب من نقلة واحدة: 13 قوة، واحدة بعد الثانية */
  level: Times;
}

/** يقيس بالطريقة التي يستخدمها اللعب: نفس المحركين ونفس حد التحليل، موقفًا بعد موقف. */
export async function measureSpeed(
  stockfish: Pick<AnalysisEngine, 'analyze'>,
  maia: Pick<Maia, 'evaluate'>,
  onProgress: (done: number, total: number) => void,
): Promise<SpeedReport> {
  const played = replay(SPEED_GAME);
  const pairs = played.flatMap((move, i) => (i % PAIR_EVERY === 0 ? [{ ply: i + 1, fen: move.fenAfter }] : []));
  const measured = played.filter((_, i) => i % LEVEL_EVERY === 0);
  const total = played.length + 1 + pairs.length + measured.length;
  let done = 0;
  const time = async (work: () => Promise<unknown>) => {
    onProgress(done, total);
    const started = performance.now();
    await work();
    done += 1;
    return performance.now() - started;
  };

  const alone: number[] = [];
  for (let ply = 0; ply <= played.length; ply += 1) {
    alone.push(await time(() => stockfish.analyze(SPEED_GAME.slice(0, ply))));
  }
  const together: number[] = [];
  for (const { ply, fen } of pairs) {
    together.push(
      await time(async () => {
        await maia.evaluate({ fen, ...opponentElos(700, 700) });
        await stockfish.analyze(SPEED_GAME.slice(0, ply));
      }),
    );
  }
  const levels: number[] = [];
  for (const { fenBefore, uci } of measured) {
    levels.push(
      await time(() => moveEvidence((input) => maia.evaluate(input), { fen: fenBefore, uci }, 700)),
    );
  }
  return {
    analysis: summarizeTimes(alone),
    withReply: summarizeTimes(together),
    level: summarizeTimes(levels),
  };
}
