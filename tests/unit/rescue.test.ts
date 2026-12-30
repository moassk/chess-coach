import { beforeAll, describe, expect, it } from 'vitest';
import { answerSay, passNeeded, rightSay, type DrillMove } from '../../src/coach/drills/words';
import { bestTalk, playedTalk } from '../../src/coach/talk/moveTalk';
import type { GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { talkGameOf } from '../coach/talkGame';
import { DRAWN, linesOf, LONG_BLACK, USER_A, USER_B, USER_C } from '../games';
import { loadStockfish } from '../engine/stockfish';

let engine: UciEngine;
beforeAll(async () => {
  engine = await loadStockfish();
}, 60_000);

const fenAt = (game: GameRecord, ply: number, uci?: string) =>
  new Game([...game.moves.slice(0, ply), ...(uci ? [uci] : [])]).position.fen;

/** جواب uci في موقف من مباراة، بتحليل المحرك الحقيقي لما بعده و«لو مرّرت». */
async function drill(game: GameRecord, ply: number, uci = game.moves[ply] ?? ''): Promise<DrillMove> {
  const lines = linesOf(game);
  const before = lines[ply] ?? [];
  const idle = passNeeded(fenAt(game, ply), before[0]?.pv[0] ?? '');
  const after = uci === game.moves[ply] ? (lines[ply + 1] ?? []) : ((await engine.probe(fenAt(game, ply, uci))) ?? []);
  const pass = idle ? await engine.probe(idle) : null;
  return { moves: game.moves.slice(0, ply), uci, previous: lines[ply - 1], before, after, pass, coachId: 'abu-saleh' };
}
const best = (game: GameRecord, ply: number) => linesOf(game)[ply]?.[0]?.pv[0] ?? '';

describe('السبب الكامل: القطعة كانت ستضيع', () => {
  it.each<[string, GameRecord, number, string, string]>([
    ['بالأبيض، وياخذ', DRAWN, 10, 'وزيرك كان بيروح. ينقذه وياخذ حصاني على b8.', 'وزيرك كان بيروح. أنقذته وأخذت حصاني على b8.'],
    ['بالأسود، وياخذ، مؤنث', { ...DRAWN, playerColor: 'b' }, 5, 'قلعتك كانت بتروح. تنقذها وتاخذ وزيري على a5.', 'قلعتك كانت بتروح. أنقذتها وأخذت وزيري على a5.'],
    ['بالأبيض، ويهدد', LONG_BLACK, 10, 'وزيرك كان بيروح. الأفضل الوزير إلى d3: ينقذه ويهدد حصاني على e4.', 'وزيرك كان بيروح. أنقذته وهددت حصاني على e4.'],
    ['بالأسود، ويهدد', USER_A, 15, 'حصانك كان بيروح. الأفضل الحصان إلى h5: ينقذه ويهدد وزيري على f4.', 'حصانك كان بيروح. أنقذته وهددت وزيري على f4.'],
    ['بالأبيض، وحده', USER_B, 46, 'قلعتك كانت بتروح. الأفضل القلعة إلى e1: تنقذها.', 'قلعتك كانت بتروح. أنقذتها.'],
  ])('%s', async (_, game, ply, answer, right) => {
    const missed = await drill(game, ply);
    expect(answerSay(missed).say.text).toBe(answer);
    const found = await drill(game, ply, best(game, ply));
    expect(rightSay(found, 0).say.text).toBe(`صح عليك، هذي هي. ${right}`);
  });

  it('في المراجعة أيضًا، بجهتيها: «الأفضل»، ونقلتك إذا لعبتها', async () => {
    const lines = linesOf(USER_A);
    const talk = await talkGameOf(engine, USER_A, lines);
    expect(bestTalk(talk, 15)[0]?.text).toBe('حصانك كان بيروح. الأفضل الحصان إلى h5: ينقذه ويهدد وزيري على f4.');
    const moves = [...USER_A.moves.slice(0, 15), best(USER_A, 15)];
    const after = (await engine.analyze(moves)) ?? [];
    const good = await talkGameOf(engine, { ...USER_A, moves }, [...lines.slice(0, 16), after]);
    expect(playedTalk(good, 15)[0]?.text).toBe('حصانك كان بيروح. أنقذته وهددت وزيري على f4.');
    // نقلات المدرب بكلامها السابق
    expect(bestTalk({ ...talk, player: 'w' }, 15)[0]?.text).not.toContain('بيروح');
  }, 180_000);

  it('مثال 16...Bxb2: الفيل محمي بالوزير، ولو ما تحرك ما راح. فلا يُقال', async () => {
    const move = await drill(USER_A, 31);
    expect(move.pass).toBeNull();
    expect(answerSay(move).say.text).toBe('الأفضل كان الفيل إلى b2: ياخذ بيدقي على b2 بلا مقابل.');
    // وحتى لو طُلب «لو مرّرت»: المحرك لا ياخذه
    const idle = await engine.probe(fenAt(USER_A, 31).replace(' b ', ' w '));
    expect(idle?.[0]?.pv[0]?.slice(2, 4)).not.toBe('f6');
    expect(answerSay({ ...move, pass: idle }).say.text).not.toContain('بيروح');
  });

  it('بلا «لو مرّرت دورك»، أو والتمرير لا يكلّف: لا يظهر', async () => {
    const move = await drill(USER_A, 15);
    expect(answerSay({ ...move, pass: null }).say.text).not.toContain('بيروح');
    const [line] = move.pass ?? [];
    const cheap: PositionLines = line ? [{ ...line, score: { cp: -900 } }] : [];
    expect(answerSay({ ...move, pass: cheap }).say.text).not.toContain('بيروح');
  });
});

describe('جواب صحيح وليس الأفضل', () => {
  it('44.Ke1 في مباراة ج: صح، والأقوى كش مات في نقلتين', async () => {
    const { say, stronger } = rightSay(await drill(USER_C, 86, 'f2e1'), 0);
    expect(say.text).toBe('هذي زينة. والأقوى الوزير إلى g6: كش مات في نقلتين.');
    expect(stronger).toBe(true);
  });

  it('بالأسود: يُذكر بفرق 2% أو أكثر، لا أقل', async () => {
    const base = await drill(USER_A, 31, best(USER_A, 31));
    const score = base.before[0]?.score;
    const cp = score && 'cp' in score ? score.cp : 0;
    const answered = (lost: number) => rightSay({ ...base, uci: 'd6d5', after: [{ score: { cp: lost - cp }, pv: ['f1d3'] }] }, 1);
    expect(answered(60)).toMatchObject({
      stronger: true,
      say: { text: 'هذي زينة. والأقوى الفيل إلى b2: ياخذ بيدقي على b2 بلا مقابل.' },
    });
    expect(answered(2)).toMatchObject({ stronger: false });
    expect(answered(2).say.text).not.toContain('والأقوى');
    expect(answered(-50).stronger).toBe(false);
  });

  it('الأقوى ينقذ القطعة: سببه الكامل', async () => {
    const base = await drill(USER_A, 15, best(USER_A, 15));
    const score = base.before[0]?.score;
    const cp = score && 'cp' in score ? score.cp : 0;
    const { say } = rightSay({ ...base, uci: 'f6d5', after: [{ score: { cp: 60 - cp }, pv: ['a2a3'] }] }, 0);
    expect(say.text).toBe('هذي زينة. والأقوى الحصان إلى h5: كان بيروح، وينقذه ويهدد وزيري على f4.');
  });

  it('الأفضل نفسه، أو كش مات بالطول نفسه: لا أقوى. والأطول يُذكر معه الأقصر', async () => {
    expect(rightSay(await drill(USER_C, 86, best(USER_C, 86)), 0)).toMatchObject({ stronger: false });
    const base = await drill(USER_C, 86, 'f2e1');
    const mateIn = (left: number) => rightSay({ ...base, after: [{ score: { mate: -left }, pv: ['f5f4'] }] }, 0).stronger;
    expect([mateIn(1), mateIn(2), mateIn(4)]).toEqual([false, true, true]);
  });
});
