import { describe, expect, it } from 'vitest';
import { showSteps, type TalkSide } from '../../src/coach/talk/showMe';
import type { TalkGame } from '../../src/coach/talk/game';
import type { GameRecord } from '../../src/data/records';
import { replay } from '../../src/engine/replay';
import { Scene } from '../../src/engine/scene';
import { linesOf, LONG_BLACK, LONG_WHITE, USER_A, USER_B, USER_C, WON } from '../games';
import { talkGameWithout } from '../coach/talkGame';

const gameOf = (record: GameRecord) => talkGameWithout(record, linesOf(record));
const plyOf = (record: GameRecord, n: number) => (n - 1) * 2 + (record.playerColor === 'w' ? 0 : 1);
const texts = (record: GameRecord, n: number, side: TalkSide) =>
  showSteps(gameOf(record), plyOf(record, n), side).map(({ text }) => text);

describe('مثال التصميم: 11.Ne4 في مباراة المستخدم الثانية', () => {
  const steps = showSteps(gameOf(USER_B), plyOf(USER_B, 11), 'played');

  it('الجمل والأزرار والسهم الثاني', () => {
    expect(steps.map(({ text }) => text)).toEqual([
      'بيدقي ياخذ حصانك على e4، وصار يهدد حصانك الثاني على f3.',
      'فيلك ياخذ حصاني على f6.',
      'بيدقي ياخذ حصانك الثاني على f3.',
    ]);
    expect(steps.map(({ short }) => short)).toEqual(['بيدقي ياخذ', 'فيلك ياخذ', 'بيدقي ياخذ']);
    expect(steps.map(({ isYours }) => isYours)).toEqual([false, true, false]);
    expect(steps[0]).toMatchObject({ uci: 'd5e4', threat: 'f3' });
  });

  it('«الأفضل» تبدأ بالأفضل نفسها', () => {
    const [first] = showSteps(gameOf(USER_B), plyOf(USER_B, 11), 'best');
    expect(first).toMatchObject({ uci: 'h4f6', isYours: true });
    expect(first?.text).toMatch(/^فيلك ياخذ حصاني على f6/);
  });
});

it('كش مات: تقف عنده، ولو كانت نقلة واحدة', () => {
  // كان عندك Rc8 كش مات
  expect(texts(USER_C, 30, 'best')).toEqual(['قلعتك تروح إلى c8، كش مات.']);
  // آخر نقلة أنهت المباراة: لا شيء بعدها
  const { moves } = WON;
  expect(showSteps(gameOf(WON), moves.length - 1, 'played')).toEqual([]);
});

/** مباراة آلية: آخرها الملك ياخذ آخر قطعة، فتتعادل بنقص القطع. */
const BARE = (
  'e2e4 d7d6 f1b5 c7c6 b5a4 h7h5 b1c3 c8g4 g1f3 b7b5 a4b3 a7a6 e1g1 h5h4 f3h4 g4d1 f1d1 h8h4 d1e1 d6d5 d2d3 d5d4 ' +
  'g2g3 h4h3 e4e5 d4c3 e5e6 f7e6 b3e6 h3h6 c1h6 g7h6 e6g8 f8g7 b2c3 e8f8 e1e6 f8g8 a1e1 b8d7 e6e7 g7c3 e7e8 d8e8 ' +
  'e1e8 d7f8 e8a8 c6c5 f2f4 a6a5 a8a5 c3a5 f4f5 b5b4 f5f6 f8h7 d3d4 g8f7 g3g4 c5d4 h2h4 f7f6 g1f2 h6h5 g4h5 f6f5 ' +
  'f2e2 f5g4 h5h6 g4h4 a2a4 h4h5 e2d3 a5b6 c2c3 h5h6 c3b4 h7f6 a4a5 b6c7 d3d4 f6e8 b4b5 c7a5 d4c5 e8c7 c5c6 c7b5 c6b5'
).split(' ');

it.each([
  ['نقص القطع', BARE, 'h6g5 b5a5'],
  ['تكرار الموقف', 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'.split(' '), 'e2e4 e7e5'],
])('تعادل: لا شيء بعد آخر نقلة، ولو أعطى المحرك خطًا (%s)', (_, moves, pv) => {
  // المحرك يحلل الموقف الأخير أيضًا، وله نقلات قانونية
  const lines = moves.map(() => []) as unknown[];
  lines.push([{ pv: pv.split(' '), score: { cp: 0 } }]);
  const game = { review: { moves: replay(moves) }, lines, player: 'w' } as unknown as TalkGame;
  expect(showSteps(game, moves.length - 1, 'played')).toEqual([]);
});

/** كتابة ثانية لما تدّعيه الجملة، من رقعة قبل النقلة وبعدها وحدهما. */
const STEMS = { وزير: 'q', قلعت: 'r', فيل: 'b', حصان: 'n', بيدق: 'p', ملك: 'k' } as const;

describe.each([
  ['بالأبيض', [USER_B, LONG_WHITE]],
  ['بالأسود', [USER_A, LONG_BLACK]],
] as const)('كل خطوة في مباريات كاملة %s', (_, records) => {
  it('قانونية، من نقلة إلى أربع، وكل قطعة ومربع فيها موجودان على الرقعة', { timeout: 60_000 }, () => {
    let checked = 0;
    for (const record of records) {
      const game: TalkGame = gameOf(record);
      for (const [ply, move] of game.review.moves.entries()) {
        for (const side of ['played', 'best'] as const) {
          const steps = showSteps(game, ply, side);
          expect(steps.length).toBeLessThanOrEqual(4);
          let scene = new Scene(side === 'played' ? move.fenAfter : move.fenBefore);
          for (const [i, step] of steps.entries()) {
            const next = scene.after(step.uci);
            if (!next) throw new Error(`غير قانونية: ${step.uci}`);
            expect(step.fen).toBe(next.fen);
            expect(step.isYours).toBe(scene.turn === record.playerColor);
            const ended = next.isCheckmate || next.replies().length === 0;
            if (steps.length === 1 && i === 0 && !ended) {
              // خط من نقلة واحدة فقط
              const pv = game.lines[side === 'played' ? ply + 1 : ply]?.[0]?.pv ?? [];
              expect(pv).toHaveLength(1);
            }
            expect(step.text.includes('كش مات.') && !step.text.includes('يهدد') && !step.text.includes('تهدد')).toBe(next.isCheckmate);
            if (step.text.endsWith('كش.')) expect(next.isCheck).toBe(true);
            // «حصانك على f3»: قطعتك هناك، قبل النقلة إذا أُكلت، وبعدها إذا هُددت
            for (const [, stem, owner, square] of step.text.matchAll(
              /(وزير|قلعت|فيل|حصان|بيدق)([يك])(?: الثاني| الثانية)? على ([a-h][1-8])/g,
            )) {
              const piece = scene.at(square ?? '') ?? scene.captured(step.uci);
              expect(piece?.kind, step.text).toBe(STEMS[stem as keyof typeof STEMS]);
              expect(piece?.color === record.playerColor, step.text).toBe(owner === 'ك');
              checked += 1;
            }
            if (step.threat) {
              // يقدر ياخذها فعلًا لو مرّر الطرف الثاني دوره
              const idle = next.pass();
              const from = step.uci.slice(2, 4);
              expect(idle?.capturers(step.threat).some(({ square }) => square === from), step.text).toBe(true);
            }
            scene = next;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(80);
  });

  it('لا تنتهي بعكس الحقيقة: إذا كان الخط يخسّر قطعة فآخر خطوة خاسرة أيضًا', { timeout: 60_000 }, () => {
    for (const record of records) {
      const game = gameOf(record);
      for (const move of game.review.mine) {
        const kind = move.explanation?.kind;
        if (kind !== 'hung-piece' && kind !== 'losing-trade') continue;
        const ply = plyOf(record, move.n);
        const last = showSteps(game, ply, 'played').at(-1);
        const color = record.playerColor;
        const change = new Scene(last?.fen ?? '').balance(color) - new Scene(move.fenBefore).balance(color);
        expect(change, `${move.n} ${move.san}`).toBeLessThanOrEqual(-2);
      }
    }
  });
});
