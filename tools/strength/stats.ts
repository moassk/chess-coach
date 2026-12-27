import type { GameResult } from './game';

/** 95% من التوزيع الطبيعي. */
const Z = 1.96;

export interface Interval {
  value: number;
  low: number;
  high: number;
}

export interface Summary {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** تجاوزت حد النقلات، وهي ضمن التعادلات */
  overLimit: number;
  /** نسبة نقاط a من 0 إلى 1، بهامش 95% */
  score: Interval;
  /** فرق Elo الذي يعطي هذه النسبة. لا نهائي إذا لمست النسبة 0 أو 1 */
  elo: Interval;
  /** النسبة لما كان a أبيض، ولما كان أسود */
  asWhite: number;
  asBlack: number;
  /** متوسط الطول بالنقلات الكاملة */
  averageMoves: number;
}

export const eloOf = (score: number): number => 400 * Math.log10(score / (1 - score));
export const expectedScore = (elo: number): number => 1 / (1 + 10 ** (-elo / 400));

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

export function summarize(results: readonly GameResult[]): Summary {
  if (results.length === 0) throw new Error('لا توجد مباريات');
  const scores = results.map(({ score }) => score);
  const value = mean(scores);
  // التباين من النتائج نفسها، لأن التعادلات تجعله أقل من فوز وخسارة فقط
  const variance = mean(scores.map((score) => (score - value) ** 2));
  const margin = Z * Math.sqrt(variance / results.length);
  const [low, high] = [Math.max(0, value - margin), Math.min(1, value + margin)];
  const count = (wanted: number) => scores.filter((score) => score === wanted).length;
  const scoreAs = (color: 'w' | 'b') =>
    mean(results.filter(({ aColor }) => aColor === color).map(({ score }) => score));
  return {
    games: results.length,
    wins: count(1),
    draws: count(0.5),
    losses: count(0),
    overLimit: results.filter(({ reason }) => reason === 'move-limit').length,
    score: { value, low, high },
    elo: { value: eloOf(value), low: eloOf(low), high: eloOf(high) },
    asWhite: scoreAs('w'),
    asBlack: scoreAs('b'),
    averageMoves: mean(results.map(({ moves }) => moves.split(' ').length / 2)),
  };
}
