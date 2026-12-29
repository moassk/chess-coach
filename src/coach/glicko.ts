/**
 * Glicko-2 كما في ورقة Glickman: http://www.glicko.net/glicko/glicko2.pdf
 * الأسماء القصيرة هي رموز الورقة: mu وphi وsigma، وtau ثابت التقلب.
 */
export interface GlickoRating {
  points: number;
  /** الهامش: كلما صغر تحرّك الرقم أقل */
  deviation: number;
  volatility: number;
}

export interface GlickoResult {
  /** نقاط الخصم وهامشه */
  points: number;
  deviation: number;
  /** 1 فوز، و0.5 تعادل، و0 خسارة */
  score: number;
}

const CENTER = 1500;
const SCALE = 173.7178;
const TAU = 0.5;
const PRECISION = 1e-6;

/** الرقم بعد فترة فيها هذه النتائج، مباراة أو أكثر. */
export function glicko2(rating: GlickoRating, results: readonly GlickoResult[]): GlickoRating {
  const mu = (rating.points - CENTER) / SCALE;
  const phi = rating.deviation / SCALE;
  let information = 0;
  let surprise = 0;
  for (const { points, deviation, score } of results) {
    const g = 1 / Math.sqrt(1 + (3 * (deviation / SCALE) ** 2) / Math.PI ** 2);
    const expected = 1 / (1 + Math.exp(-g * (mu - (points - CENTER) / SCALE)));
    information += g * g * expected * (1 - expected);
    surprise += g * (score - expected);
  }
  const v = 1 / information;
  const delta = v * surprise;
  const volatility = volatilityAfter(rating.volatility, phi, v, delta);
  const wider = phi ** 2 + volatility ** 2;
  const narrower = 1 / Math.sqrt(1 / wider + 1 / v);
  return {
    points: CENTER + SCALE * (mu + narrower ** 2 * surprise),
    deviation: SCALE * narrower,
    volatility,
  };
}

/** الخطوة 5 في الورقة: الحل بطريقة Illinois. */
function volatilityAfter(sigma: number, phi: number, v: number, delta: number): number {
  const a = Math.log(sigma ** 2);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (
      (ex * (delta ** 2 - phi ** 2 - v - ex)) / (2 * (phi ** 2 + v + ex) ** 2) - (x - a) / TAU ** 2
    );
  };
  let A = a;
  let B: number;
  if (delta ** 2 > phi ** 2 + v) {
    B = Math.log(delta ** 2 - phi ** 2 - v);
  } else {
    let k = 1;
    while (f(a - k * TAU) < 0) k += 1;
    B = a - k * TAU;
  }
  let [fA, fB] = [f(A), f(B)];
  while (Math.abs(B - A) > PRECISION) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) [A, fA] = [B, fB];
    else fA /= 2;
    [B, fB] = [C, fC];
  }
  return Math.exp(A / 2);
}
