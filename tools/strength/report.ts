import type { GameResult } from './game';
import type { Pairing } from './plan';
import { summarize, type Interval } from './stats';

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const half = ({ low, high }: Interval) => ((high - low) / 2) * 100;
const points = (value: number) => {
  if (!Number.isFinite(value)) return value > 0 ? '∞' : '-∞';
  return value.toFixed(0);
};

/** جدول Markdown: صف لكل زوج، والنسبة للطرف الأول. الهامش 95%. */
export function reportText(
  plan: readonly Pairing[],
  resultsOf: (id: string) => readonly GameResult[],
): string {
  const rows = plan.flatMap(({ id }) => {
    const results = resultsOf(id);
    if (results.length === 0) return [];
    const { games, wins, draws, losses, overLimit, score, elo, ...rest } = summarize(results);
    return [
      [
        id,
        games,
        `${wins} / ${draws} / ${losses}`,
        `${percent(score.value)} ± ${half(score).toFixed(1)}`,
        `${points(elo.value)} (${points(elo.low)} إلى ${points(elo.high)})`,
        `${percent(rest.asWhite)} / ${percent(rest.asBlack)}`,
        rest.averageMoves.toFixed(0),
        overLimit,
      ].join(' | '),
    ];
  });
  return [
    '',
    '| الزوج | مباريات | فوز / تعادل / خسارة | النسبة | فرق Elo | أبيض / أسود | متوسط النقلات | فوق 200 نقلة |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row} |`),
  ].join('\n');
}
