import { describe, expect, it } from 'vitest';
import { chanceIn, NO_ANSWER, trialTalk, type Trial } from '../../src/coach/talk/trial';
import { playedTalk } from '../../src/coach/talk/moveTalk';
import type { GameRecord } from '../../src/data/records';
import { Game } from '../../src/engine/game';
import { linesOf, LONG_BLACK, USER_A, USER_B, USER_C } from '../games';
import { talkGameWithout } from '../coach/talkGame';
import { cp, linesOf as written } from '../coach/lines';

const talkOf = (record: GameRecord) => talkGameWithout(record, linesOf(record));

describe.each([
  ['بالأبيض', USER_B],
  ['بالأسود', USER_A],
] as const)('جملة التجربة من قوالب المراجعة نفسها، %s', (_, record) => {
  const game = talkOf(record);
  it('نقلة المباراة نفسها لو جُرّبت: الجملة نفسها التي في المراجعة', { timeout: 180_000 }, () => {
    let compared = 0;
    for (const [ply, move] of game.review.moves.entries()) {
      if (ply < 1) continue;
      const trial: Trial = { base: record.moves.slice(0, ply), tried: [move.uci] };
      const texts = trialTalk(game, trial, (at) => game.lines[at]).map(({ text }) => text);
      // التجربة تتكلم عن نقلة وحدة وصيغتها الأولى
      expect(texts[0]).toBe(playedTalk(game, ply, 1)[0]?.text);
      compared += 1;
    }
    expect(compared).toBeGreaterThan(30);
  });

  it('فرصتي أنا دائمًا، مهما كان صاحب الدور', () => {
    for (const [ply, move] of game.review.moves.entries()) {
      const { position } = new Game(record.moves.slice(0, ply));
      const chance = move.side === record.playerColor ? move.chanceBefore : 100 - move.chanceBefore;
      expect(chanceIn(game, position, game.lines[ply])).toBeCloseTo(chance, 6);
    }
  });
});

it('قبل أي نقلة، ولما لا يجيب المحرك: يقولها ولا يخترع', () => {
  const game = talkOf(USER_B);
  const base = USER_B.moves.slice(0, 21);
  expect(trialTalk(game, { base, tried: [] }, () => undefined)[0]?.text).toMatch(/^حرّك أي قطعة/);
  const trial = { base, tried: ['e7g6'] };
  expect(trialTalk(game, trial, () => undefined)[0]?.text).toBe(NO_ANSWER);
  // جواب فارغ لموقف لم ينتهِ: لم يجب
  expect(trialTalk(game, trial, (at) => (at === 22 ? [] : game.lines[at]))[0]?.text).toBe(NO_ANSWER);
  expect(chanceIn(game, new Game(base).position, undefined)).toBeNull();
});

it('خطأ في التجربة له سببه المثبت: قطعة تنوكل بلا رد', () => {
  const game = talkOf(USER_B);
  // بعد 11.Bxf6 gxf6 يضع الوزير على b5 حيث ياخذه بيدق
  const base = [...USER_B.moves.slice(0, 20), 'h4f6', 'g7f6'];
  const after = [...base, 'b4b5'];
  const lines: Record<number, ReturnType<typeof written>> = {
    22: written([cp(500), 'e1c1 e7g6 b4b3']),
    23: written([cp(500), 'c6b5 f1b5 c8g4 e1g1 g4f3']),
  };
  const said = trialTalk(game, { base, tried: ['b4b5'] }, (at) => lines[at]);
  expect(new Game(after).position.outcome).toBeNull();
  expect(said[0]?.text).toMatch(/وزيرك على b5/);
});

it.each([
  ['كش مات لي بالأبيض', USER_C, 58, 'c1c8', 'هنا تنتهي المباراة: فزت بكش مات.', 100],
  ['كش مات لي بالأسود', LONG_BLACK, 49, 'c8h3', 'هنا تنتهي المباراة: فزت بكش مات.', 100],
  ['جمود', USER_C, 84, 'b8c8', 'هنا تنتهي المباراة: تعادل بالجمود.', 50],
] as const)('نهاية في التجربة: %s', (_, record, at, uci, text, chance) => {
  const game = talkOf(record);
  const trial = { base: record.moves.slice(0, at), tried: [uci] };
  expect(trialTalk(game, trial, () => undefined).map((one) => one.text)).toEqual([text]);
  expect(chanceIn(game, new Game([...trial.base, uci]).position, undefined)).toBe(chance);
});
