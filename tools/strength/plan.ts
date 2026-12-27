/** طرف في مباراة القياس. */
export interface Side {
  /** يصل إلى Maia كـ eloSelf، ويصل إلى الطرف الآخر كـ eloOppo */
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

/** القياسات المعروفة. اسم القياس هو اسم ملف نتائجه في results/. */
export const PLANS: Record<string, Pairing[]> = {
  // أ) الترتيب: كل مستوى ضد الأقل منه بـ200
  order: [800, 1000, 1200, 1400, 1600].map((high, i) =>
    pair(
      1 + i,
      `${high} ضد ${high - 200}`,
      { strength: high, floor: FLOOR },
      { strength: high - 200, floor: FLOOR },
    ),
  ),
  // ب) أثر الحد: خصمنا ضد Maia الأصلي بنفس القوة
  floor: [600, 1000, 1600].map((strength, i) =>
    pair(11 + i, `${strength}: حد 2% ضد بلا حد`, { strength, floor: FLOOR }, { strength, floor: 0 }),
  ),
};
