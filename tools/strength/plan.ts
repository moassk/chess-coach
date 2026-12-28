/** طرف في مباراة القياس. */
export interface Side {
  /** القوة المعروضة في التطبيق. تتحول إلى تقييم Maia بدالة التطبيق نفسها (opponentElos) */
  strength: number;
  /** أقل احتمال نقلة يلعبها. 0 يعني Maia الأصلي بلا حد */
  floor: number;
}

export interface Pairing {
  id: string;
  a: Side;
  b: Side;
  /** بذرة المباراة رقم i هي firstSeed + i. لا تتكرر بذرة بين زوجين */
  firstSeed: number;
  /** قيس قبل maiaElo، وكانت القوة هي التقييم نفسه. يُعرض جدوله، ولا يُلعب */
  archived?: boolean;
}

/** حد وقت القياس، ثابت هنا حتى لا تتغير نتائج محفوظة إذا تغيّر MIN_PROBABILITY في التطبيق. */
const FLOOR = 0.02;
const SEEDS_PER_PAIR = 10_000;

const pair = (index: number, id: string, a: Side, b: Side): Pairing => ({
  id,
  a,
  b,
  firstSeed: index * SEEDS_PER_PAIR,
});

/** كل مستوى ضد الأقل منه بـ200. */
const steps = (firstIndex: number) =>
  [800, 1000, 1200, 1400, 1600].map((high, i) =>
    pair(
      firstIndex + i,
      `${high} ضد ${high - 200}`,
      { strength: high, floor: FLOOR },
      { strength: high - 200, floor: FLOOR },
    ),
  );

const archive = (pairings: Pairing[]) =>
  pairings.map((pairing) => ({ ...pairing, archived: true }));

/** القياسات المعروفة. اسم القياس هو اسم ملف نتائجه في results/. */
export const PLANS: Record<string, Pairing[]> = {
  // الترتيب بعد دالة القوة، ببذور لم تُحسب عليها
  calibrated: steps(21),
  // الترتيب قبل الدالة. منه حُسبت
  order: archive(steps(1)),
  // أثر الحد قبل الدالة: خصمنا ضد Maia الأصلي بنفس القوة
  floor: archive(
    [600, 1000, 1600].map((strength, i) =>
      pair(
        11 + i,
        `${strength}: حد 2% ضد بلا حد`,
        { strength, floor: FLOOR },
        { strength, floor: 0 },
      ),
    ),
  ),
};
