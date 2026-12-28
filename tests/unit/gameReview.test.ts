import { describe, expect, it } from 'vitest';
import type { Explanation, ReasonKind } from '../../src/coach/explain';
import { isMistake, lessonOf, MOMENTS, reviewGame, type ReviewedMove } from '../../src/coach/gameReview';
import type { MoveLabel } from '../../src/coach/moves';
import { momentsText } from '../../src/coach/review';
import { PIECE_VALUES } from '../../src/engine/scene';
import { analyzeGame } from '../engine/stockfish';
import { DRAWN, linesOf, LOST, WON } from '../games';

const review = (game: typeof WON) => reviewGame(game.moves, linesOf(game), game.playerColor);

describe('أهم اللحظات', () => {
  it('أكبر أربعة أخطاء ومعها «رائع» واحدة، بترتيب المباراة', () => {
    for (const game of [WON, LOST]) {
      const { mine, moments } = review(game);
      expect(moments).toHaveLength(MOMENTS);
      expect(moments.map(({ n }) => n)).toEqual(moments.map(({ n }) => n).sort((a, b) => a - b));
      expect(moments.filter(({ label }) => label === 'great')).toHaveLength(1);
      const chosen = moments.filter(isMistake);
      const smallest = Math.min(...chosen.map(({ loss }) => loss));
      const left = mine.filter((move) => isMistake(move) && !chosen.includes(move));
      for (const move of left) expect(move.loss).toBeLessThanOrEqual(smallest);
      // نقلات اللاعب فقط
      for (const move of moments) expect(move.side).toBe(game.playerColor);
    }
  });

  it('أقل من خمسة: عددها الحقيقي، ولا نكملها بنقلات جيدة', () => {
    // فخ الأحمق: للأسود «أفضل نقلة» بدون أخطاء، وللأبيض خطأ كبير وضعيفة
    const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    const lines = [
      [{ score: { cp: 34 }, pv: ['e2e4'] }],
      [{ score: { cp: 65 }, pv: ['e7e5'] }],
      [{ score: { cp: -64 }, pv: ['e2e4'] }],
      [{ score: { mate: 1 }, pv: ['d8h4'] }],
      [],
    ];
    expect(reviewGame(moves, lines, 'w').moments.map(({ n, label }) => [n, label])).toEqual([
      [1, 'weak'],
      [2, 'blunder'],
    ]);
    expect(reviewGame(moves, lines, 'b').moments).toEqual([]);
    expect([1, 2, 3, 5].map(momentsText)).toEqual([
      'أهم لحظة',
      'أهم لحظتين',
      'أهم 3 لحظات',
      'أهم 5 لحظات',
    ]);
  });
});

describe('درسك', () => {
  const move = (label: MoveLabel, kind: ReasonKind | null, loss = 12) =>
    ({ label, loss, explanation: kind && ({ kind, text: '', focus: [] } as Explanation) }) as ReviewedMove;

  it('أكثر سبب تكرر، وعند التساوي الأكثر خسارة', () => {
    expect(
      lessonOf([
        move('mistake', 'hung-piece'),
        move('blunder', 'missed-mate', 50),
        move('weak', 'hung-piece', 6),
      ]),
    ).toMatch(/^تركت قطعة بلا حماية مرتين\./);
    expect(lessonOf([move('weak', 'hung-piece', 6), move('blunder', 'missed-mate', 50)])).toMatch(
      /^فاتك كش مات مرة\./,
    );
    const five = Array.from({ length: 5 }, () => move('mistake', 'missed-capture'));
    expect(lessonOf(five)).toMatch(/^فاتك أكل مجاني 5 مرات\./);
  });

  it('بدون سبب مثبت لا درس', () => {
    expect(lessonOf([])).toBeNull();
    expect(lessonOf([move('blunder', null, 60), move('mistake', null)])).toBeNull();
    expect(review(DRAWN).lesson).toBe(lessonOf(review(DRAWN).mine));
  });
});

it('كل قطعة ومربع في كل شرح موجود على الرقعة فعلًا', () => {
  const names: Record<string, string> = {
    ملك: 'k', وزير: 'q', قلعت: 'r', فيل: 'b', حصان: 'n', بيدق: 'p',
  };
  expect(Object.values(names).sort()).toEqual(Object.keys(PIECE_VALUES).sort());
  let checked = 0;
  for (const game of [WON, LOST, DRAWN, { ...DRAWN, playerColor: 'b' as const }]) {
    for (const { explanation, fenBefore, fenAfter, side } of review(game).mine) {
      if (!explanation) continue;
      // «وزيره على b6»: قطعة خصمك، و«حصانك على d5»: قطعتك
      for (const [, stem, owner, square] of explanation.text.matchAll(
        /(ملك|وزير|قلعت|فيل|حصان|بيدق)([كه]) على ([a-h][1-8])/g,
      )) {
        // القطعة التي ستُؤكل قد تكون هي التي انتقلت، فمكانها بعد النقلة
        const isYourLoss = explanation.kind === 'hung-piece' || explanation.kind === 'losing-trade';
        const fen = isYourLoss ? fenAfter : fenBefore;
        const rows = (fen.split(' ')[0] ?? '')
          .replace(/\d/g, (digit) => ' '.repeat(Number(digit)))
          .split('/');
        const found = rows[8 - Number(square?.charAt(1))]?.charAt((square ?? '').charCodeAt(0) - 97);
        const white = (owner === 'ك') === (side === 'w');
        const piece = names[stem ?? ''] ?? '';
        expect(found, explanation.text).toBe(white ? piece.toUpperCase() : piece);
        checked += 1;
      }
    }
  }
  expect(checked).toBeGreaterThan(0);
});

it('تحليلات الاختبارات مأخوذة من المحرك الحقيقي بحدّه الحالي', async () => {
  expect(await analyzeGame(DRAWN.moves)).toEqual(linesOf(DRAWN));
}, 30_000);
