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

/** يختار نقلة عشوائيًا حسب احتمالها، لا الأعلى دائمًا. هكذا يلعب Maia مثل البشر. */
export function pickMove(moves: readonly Weighted[], random: () => number): string {
  const total = moves.reduce((sum, move) => sum + move.probability, 0);
  let left = random() * total;
  for (const { uci, probability } of moves) {
    left -= probability;
    if (left < 0) return uci;
  }
  // تقريب الكسور قد يبقي جزءًا صغيرًا جدًا
  const last = moves[moves.length - 1];
  if (!last) throw new Error('لا توجد نقلات للاختيار');
  return last.uci;
}

/** أقل تقييم يفهمه Maia-3. */
const LOWEST_ELO = 600;

/** الخصم يلعب بقوته المختارة، ويحسب لاعبه بنقاطه الحقيقية. */
export function opponentElos(strength: number, playerPoints: number) {
  return { eloSelf: strength, eloOppo: Math.max(LOWEST_ELO, playerPoints) };
}
