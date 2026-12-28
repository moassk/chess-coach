import { describe, expect, it } from 'vitest';
import type { Explanation, ReasonKind } from '../../src/coach/explain';
import { isMistake, lessonOf, MOMENTS, reviewGame, type ReviewedMove } from '../../src/coach/gameReview';
import type { MoveLabel } from '../../src/coach/moves';
import { momentsText } from '../../src/coach/review';
import { PIECE_VALUES } from '../../src/engine/scene';
import { analyzeGame } from '../engine/stockfish';
import { DRAWN, linesOf, LOST, USER_C, WON } from '../games';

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

describe('المات الفائت والجمود، من مباراة المستخدم', () => {
  const game = review(USER_C);
  const at = (name: string) => game.mine.find(({ n, san }) => `${n}.${san}` === name);

  it('30.Rc7 فرصة ضائعة بجملتها مع أن فرصته لم تنقص، والدقة كما كانت', () => {
    expect(at('30.Rc7')).toMatchObject({
      label: 'miss',
      loss: 0,
      explanation: { text: 'كان عندك كش مات في نقلة وحدة: القلعة إلى c8.' },
    });
    // الدقة من خسارة النقلة لا من تصنيفها
    expect(game.summary.w.accuracy).toBe(79);
  });

  it('44.Kg3 جمود، ودرسه يسبق غيره', () => {
    expect(at('44.Kg3')?.explanation?.kind).toBe('stalemated');
    expect(game.lesson).toBe('قبل كل نقلة، تأكد إن ملكه يقدر يتحرك أو إنه في كش.');
  });

  it('الاثنتان من أهم اللحظات، والعدد لا يزيد', () => {
    expect(game.moments).toHaveLength(MOMENTS);
    expect(game.moments.map(({ n }) => n)).toEqual(expect.arrayContaining([30, 44]));
  });

  it('عدة مات فائت: أولها فقط من أهم اللحظات، وكلها فرصة ضائعة', () => {
    // 3.Qxe5 مات في ثلاث نقلات متتالية، والأبيض يلعب بيادق
    const moves = 'e2e4 e7e5 d1h5 e8e7 d2d3 a7a6 a2a3 b7b6 b2b3 c7c6'.split(' ');
    const lines = Array.from({ length: moves.length + 1 }, (_, ply) => {
      // المواقف 4 و6 و8 و10 للأبيض، وعنده المات. وغيرها النقلة الملعوبة نفسها
      if (ply >= 4 && ply % 2 === 0) return [{ score: { mate: 1 }, pv: ['h5e5'] }];
      return [{ score: ply > 4 ? { mate: -1 } : { cp: 0 }, pv: [moves[ply] ?? ''] }];
    });
    const many = reviewGame(moves, lines, 'w');
    const missed = many.mine.filter(({ label }) => label === 'miss');
    expect(missed.map(({ n }) => n)).toEqual([3, 4, 5]);
    expect(many.moments.filter(({ label }) => label === 'miss').map(({ n }) => n)).toEqual([3]);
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
