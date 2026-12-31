import type { PracticeRecord } from '../../data/records';

/** مستوى الألغاز بين هذين دائمًا: خارجهما لا ألغاز في البنك. */
export const LEVEL_RANGE = { least: 600, most: 1400 } as const;
/** لغز جديد لا يبعد عن مستواك أكثر من هذا */
export const LEVEL_REACH = 100;
/** أكبر ما يتحرك المستوى بلغز واحد. لغز على مستواك: نصفه */
const STEP = 40;

/**
 * كيف انتهى اللغز. clean: صح من أول مرة. colored: صح، وفتحت «القطع غير المحمية».
 * hinted: طلبت «لمّح لي» وما غلطت. wrong: غلطت ولو مرة.
 */
export type PuzzleResult = 'clean' | 'colored' | 'hinted' | 'wrong';

const inRange = (level: number) => Math.min(LEVEL_RANGE.most, Math.max(LEVEL_RANGE.least, level));

/** أول مرة: أقرب رقم لنقاطك بين 600 و1400. بعدها مستقل عنها. */
export const startingLevel = (points: number): number => inRange(points);

/** المستوى بعد لغز: بمعادلة Elo، فلغز أصعب منك يرفعك أكثر. التلميح لا يرفع ولا ينزّل. */
export function levelAfter(level: number, rating: number, result: PuzzleResult): number {
  const expected = 1 / (1 + 10 ** ((rating - level) / 400));
  const change = { clean: 1 - expected, colored: (1 - expected) / 2, hinted: 0, wrong: -expected }[result];
  return inRange(level + STEP * change);
}

type Practice = ReadonlyMap<string, PracticeRecord>;

/** آخر لغز جاوبته. */
const latest = (records: Practice): PracticeRecord | null =>
  [...records.values()]
    .filter(({ kind, level }) => kind === 'puzzle' && level !== null)
    .reduce<PracticeRecord | null>((last, one) => (last && Date.parse(last.at) >= Date.parse(one.at) ? last : one), null);

/** مستواك الآن: المحفوظ مع آخر لغز، أو البداية من نقاطك. */
export const levelNow = (records: Practice, points: number): number => latest(records)?.level ?? startingLevel(points);

/** وقت الجواب الجديد. الساعة رجعت للخلف: بعد آخر جواب، فيبقى الأحدث هو الأخير. */
export function answerTime(records: Practice, now: Date): string {
  const last = latest(records);
  return new Date(Math.max(now.getTime(), last ? Date.parse(last.at) + 1 : 0)).toISOString();
}
