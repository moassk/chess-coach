export interface Weighted {
  uci: string;
  probability: number;
}

/** أرقام عشوائية من 0 إلى أقل من 1، ونفس البذرة تعطي نفس التسلسل (mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * نقلة احتمالها أقل من هذا لا يلعبها الخصم. بدونه تخرج أحيانًا نقلات شبه مستحيلة، مثل 1...h6 باحتمال 0.12%.
 * يؤثر على القوة الفعلية، ويُضبط في الخطوة 3.
 */
export const MIN_PROBABILITY = 0.02;

/**
 * يختار نقلة عشوائيًا حسب احتمالها، لا الأعلى دائمًا. هكذا يلعب Maia مثل البشر.
 * النقلات النادرة تُستبعد، والباقي يحتفظ بنسبه بينها. إذا كانت كلها نادرة تُلعب الأعلى.
 * floor يغيّره القياس في tools/strength فقط، و0 يعني بلا حد.
 */
export function pickMove(
  moves: readonly Weighted[],
  random: () => number,
  floor = MIN_PROBABILITY,
): string {
  const common = moves.filter((move) => move.probability >= floor);
  if (common.length === 0) return likeliest(moves);
  const total = common.reduce((sum, move) => sum + move.probability, 0);
  let left = random() * total;
  for (const { uci, probability } of common) {
    left -= probability;
    if (left < 0) return uci;
  }
  // تقريب الكسور قد يبقي جزءًا صغيرًا جدًا
  return likeliest(common);
}

function likeliest(moves: readonly Weighted[]): string {
  const [first, ...rest] = moves;
  if (!first) throw new Error('لا توجد نقلات للاختيار');
  return rest.reduce((best, move) => (move.probability > best.probability ? move : best), first).uci;
}

/** أقل تقييم يفهمه Maia-3. */
const LOWEST_ELO = 600;

/** الخصم يلعب بقوته المختارة، ويحسب لاعبه بنقاطه الحقيقية. */
export function opponentElos(strength: number, playerPoints: number) {
  return { eloSelf: strength, eloOppo: Math.max(LOWEST_ELO, playerPoints) };
}
