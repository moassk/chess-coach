import { beforeAll, describe, expect, it } from 'vitest';
import { closingTalk, chancesOf, openingTalk, turningPoint } from '../../src/coach/talk/gameTalk';
import { moveBenefits } from '../../src/coach/talk/benefit';
import type { TalkGame } from '../../src/coach/talk/game';
import { bestTalk, findingAt, playedTalk, secondBest, talkAbout, topBenefit } from '../../src/coach/talk/moveTalk';
import {
  askAbout,
  commentOnTry,
  mainPoint,
  protectedBy,
  reply,
  type Intent,
  type ReviewAnswer,
} from '../../src/coach/talk/question';
import type { GameRecord } from '../../src/data/records';
import { winChance } from '../../src/coach/winChance';
import { Scene } from '../../src/engine/scene';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { closeSecond, isMistake } from '../../src/coach/gameReview';
import { talkGameOf } from '../coach/talkGame';
import { cp, linesOf as written, play } from '../coach/lines';
import { loadStockfish } from '../engine/stockfish';
import { linesOf, LOST, USER_A, USER_B, USER_C, WON } from '../games';

/** أهم فائدة لنقلة على موقف، بلا خط محرك. */
const benefit = (fen: string, uci: string, takenOn: string | null = null) => {
  play(fen, uci);
  return moveBenefits(new Scene(fen), uci, null, takenOn)[0] ?? null;
};
const kind = (fen: string, uci: string) => benefit(fen, uci)?.kind ?? null;

describe('فائدة النقلة: كل واحدة وموقف يشبهها', () => {
  it('أكل بلا رد، وأكل محمي، ورد على أكل', () => {
    const FREE = '6k1/5ppp/1q6/3N4/8/8/5PPP/6K1 w - - 0 9';
    expect(benefit(FREE, 'd5b6')).toMatchObject({ kind: 'takes', how: 'free', target: { square: 'b6' } });
    const GUARDED = '6k1/p4ppp/1q6/3N4/8/8/5PPP/6K1 w - - 0 9';
    expect(benefit(GUARDED, 'd5b6')).toMatchObject({ kind: 'takes', how: 'wins' });
    const EVEN = '6k1/p4ppp/1n6/3N4/8/8/5PPP/6K1 w - - 0 9';
    expect(benefit(EVEN, 'd5b6')).toMatchObject({ kind: 'takes', how: 'even' });
    expect(benefit(EVEN, 'd5b6', 'b6')).toMatchObject({ kind: 'takes', how: 'back' });
    // حصان ياخذ بيدقًا محميًا: خسارة، فليست فائدة
    expect(kind('6k1/p4ppp/1p6/3N4/8/8/5PPP/6K1 w - - 0 9', 'd5b6')).toBeNull();
  });

  it('أنقذ قطعة مهددة: تحركت، أو صارت آمنة مكانها. وقطعة لم تكن مهددة لا', () => {
    const THREAT = '6k1/5ppp/8/8/3p4/2N5/5PPP/6K1 w - - 0 9';
    expect(benefit(THREAT, 'c3e4')).toMatchObject({ kind: 'saves', moved: true, piece: { square: 'e4' } });
    // هربت إلى مربع تنوكل فيه
    expect(kind('6k1/4p1pp/8/5p2/3p4/2N5/5PPP/6K1 w - - 0 9', 'c3e4')).not.toBe('saves');
    expect(kind('6k1/5ppp/8/8/8/2N5/5PPP/6K1 w - - 0 9', 'c3e4')).not.toBe('saves');
  });

  it('يهدد قطعة: يقدر يكسبها. والمحمية بمثلها، والمربوط، لا', () => {
    const FORK = '6k1/5ppp/3r4/8/8/2N5/5PPP/6K1 w - - 0 9';
    expect(benefit(FORK, 'c3e4')).toMatchObject({ kind: 'threatens', target: { square: 'd6' } });
    // حصان محمي ببيدق: تبادل، وليس تهديدًا
    expect(kind('6k1/2p2ppp/3n4/8/8/2N5/5PPP/6K1 w - - 0 9', 'c3e4')).not.toBe('threatens');
    // الحصان ينوكل في مكانه الجديد
    expect(kind('6k1/6pp/3r4/5p2/8/2N5/5PPP/6K1 w - - 0 9', 'c3e4')).not.toBe('threatens');
  });

  it('مات، وكش، وتبييت، وتطوير، وعمود مفتوح', () => {
    expect(benefit('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 9', 'e1e8')).toEqual({ kind: 'mate', moves: 1 });
    expect(kind('6k1/5pp1/7p/8/8/8/5PPP/4R1K1 w - - 0 9', 'e1e8')).toBe('checks');
    const CASTLE = 'rnbqk2r/pppp1ppp/5n2/2b1p3/4P3/3P1N2/PPP1BPPP/RNBQK2R w KQkq - 0 5';
    expect(kind(CASTLE, 'e1g1')).toBe('castles');
    // بلا بيدق على g2: الملك ليس آمنًا
    expect(kind(CASTLE.replace('PPP1BPPP', 'PPP1BP1P'), 'e1g1')).not.toBe('castles');
    expect(kind('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'b1c3')).toBe('develops');
    expect(kind('6k1/5pp1/7p/p7/8/8/P4PPP/R5K1 w - - 0 9', 'a1d1')).toBe('open-file');
    expect(kind('6k1/3p1pp1/7p/p7/8/8/P4PPP/R5K1 w - - 0 9', 'a1d1')).not.toBe('open-file');
    // بلا مهرب لملكه: القلعة على d1 تهدد كش مات على d8، وهذا أهم من العمود
    expect(kind('6k1/5ppp/8/p7/8/8/P4PPP/R5K1 w - - 0 9', 'a1d1')).toBe('threatens-mate');
    expect(kind('4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 9', 'h2h3')).toBe('stops-mate');
    expect(kind('4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 9', 'a2a7')).not.toBe('stops-mate');
    // نقلة بيدق بلا شيء
    expect(kind('6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 9', 'h2h3')).toBeNull();
  });
});

it('بيدق ترقّى: الفاعل هو الوزير الجديد، لا البيدق', () => {
  const fenBefore = '4q3/1KP3pp/1P6/8/4k3/8/8/8 w - - 1 47';
  const moves = [{ fenBefore, fenAfter: play(fenBefore, 'c7c8q'), uci: 'c7c8q' }];
  const game = { review: { moves }, lines: [[]], passes: {}, player: 'w' } as unknown as TalkGame;
  expect(topBenefit(game, 0, 'c7c8q')).toMatchObject({
    benefit: { kind: 'threatens', target: { square: 'e8' } },
    mover: { kind: 'q', square: 'c8' },
  });
});

describe('مباريات المستخدم الثلاث', () => {
  let engine: UciEngine;
  const games = new Map<GameRecord, TalkGame>();
  const of = (record: GameRecord) => games.get(record) as TalkGame;
  /** رقم نقلة للاعب في المباراة. */
  const plyOf = (record: GameRecord, n: number) => (n - 1) * 2 + (record.playerColor === 'w' ? 0 : 1);
  const texts = (record: GameRecord, n: number, variant = 0) =>
    talkAbout(of(record), plyOf(record, n), variant).map(({ text }) => text);
  const replyTo = (record: GameRecord, n: number, intent: Intent) =>
    reply(of(record), plyOf(record, n), intent, 0).map(({ text }) => text);

  beforeAll(async () => {
    engine = await loadStockfish();
    for (const record of [USER_A, USER_B, USER_C, WON, LOST]) {
      games.set(record, await talkGameOf(engine, record, linesOf(record)));
    }
  }, 180_000);

  it('الخطأ: السبب في جهة «لعبت»، والأفضل وفائدته في جهته، والفرصة ليست جملة', () => {
    expect(texts(USER_A, 8)).toEqual([
      'حصانك على f6 كان مهدد من بيدقي على e5، وما عالجته.',
      'حصانك كان بيروح. الأفضل الحصان إلى h5: ينقذه ويهدد وزيري على f4.',
    ]);
    expect(texts(USER_B, 11)).toEqual([
      'حصانك على e4 مكشوف. بيدقي على d5 ياخذه، وما عندك قطعة ترد.',
      'الأفضل كان الفيل إلى f6: ياخذ حصاني على f6.',
    ]);
    const sides = (record: GameRecord, n: number) =>
      [playedTalk, bestTalk].map((side) => side(of(record), plyOf(record, n), 0).map(({ text }) => text));
    expect(sides(USER_B, 11)).toEqual([
      ['حصانك على e4 مكشوف. بيدقي على d5 ياخذه، وما عندك قطعة ترد.'],
      ['الأفضل كان الفيل إلى f6: ياخذ حصاني على f6.'],
    ]);
  });

  it('لعبت الأفضل: لا جهة ثانية. ونقلته لها أفضلها من جهته هو', () => {
    for (const [, game] of games) {
      for (const [ply, move] of game.review.moves.entries()) {
        const [best, ...more] = bestTalk(game, ply);
        expect(more).toEqual([]);
        if (move.uci === move.bestUci) {
          expect(best).toBeUndefined();
          continue;
        }
        const isHis = move.side !== game.player;
        expect(best?.text).toMatch(isHis ? /^(الأفضل عندي كان|كان لازم ألعب) / : /^(الأفضل كان |أقوى منها |\S+ (كان بيروح|كانت بتروح)\. )/);
        // ما تاخذه أو تهدده نقلته قطعتك، ونقلتك قطعته
        for (const [, owner] of (best?.text ?? '').matchAll(/(?:ياخذ|تاخذ|يهدد|تهدد) (?:وزير|قلعت|فيل|حصان|بيدق)([يك]) على/g)) {
          expect(owner, best?.text).toBe(isHis ? 'ك' : 'ي');
        }
      }
    }
  }, 180_000);

  it('ثاني أفضل: فرقه عن الأفضل أقل من 5%، وليس ما لُعب', () => {
    let shown = 0;
    for (const [, game] of games) {
      for (const [ply, move] of game.review.moves.entries()) {
        const second = secondBest(game, ply);
        const [best, other] = game.lines[ply] ?? [];
        const gap = best && other ? winChance(best.score) - winChance(other.score) : Infinity;
        if (second === null) {
          // لا تظهر وهي بعيدة، أو هي ما لُعب، أو تسلّم قطعة
          const uci = other?.pv[0];
          if (gap < 5 && uci !== move.uci) expect(closeSecond(move.fenBefore, game.lines[ply] ?? [])).toBeNull();
          continue;
        }
        shown += 1;
        expect(gap).toBeLessThan(5);
        expect(second.uci).not.toBe(move.uci);
        expect(second.uci).not.toBe(move.bestUci);
      }
    }
    expect(shown).toBeGreaterThan(50);
  });

  it('ما كان يهددك قبلها، إذا أكده المحرك وليس هو السبب نفسه', () => {
    expect(texts(USER_A, 9)[1]).toBe('وقبلها بيدقي على e5 كان يهدد حصانك على f6.');
    expect(texts(USER_A, 8).join()).not.toContain('وقبلها');
    expect(texts(USER_A, 12).join()).not.toContain('وقبلها');
  });

  it('مات فاتك وفرصتك لم تتغير، والجمود', () => {
    expect(texts(USER_C, 30)).toEqual([
      'كان عندك كش مات في نقلة وحدة: القلعة إلى c8.',
      'الأفضل كان القلعة إلى c8: كش مات.',
    ]);
    expect(texts(USER_C, 44)[0]).toBe('ما بقى لي ولا نقلة وأنا مو في كش. هذي جمود وتعادل.');
  });

  it('«أحمي قطعة»: يعترف بما حمته نقلتك فعلًا، ولا يوافق على غيره', () => {
    expect(replyTo(USER_B, 7, 'protect')[1]).toBe('فعلًا، فيلك كان مهدد من بيدقي على h6، والحين آمن.');
    expect(replyTo(USER_A, 8, 'protect')[1]).toBe(
      'القطعة اللي احتاجت حماية هي حصانك على f6، ونقلتك ما حمته.',
    );
    expect(replyTo(USER_A, 16, 'protect')[1]).toBe('أفهمك، لكن ما لقيت قطعة لك احتاجت حماية هنا.');
    // صار لها حامٍ، وما زالت تنوكل
    expect(replyTo(USER_B, 24, 'protect')[1]).toBe('وزيرك على b3 صار يحمي قلعتك على d1، بس هذا ما يكفي.');
  });

  it('«أحمي قطعة»: ما انكشف لأن حصانك تحرك لا يُحسب حماية من حصانك', () => {
    const guarded = (fen: string) => protectedBy(new Scene(fen), new Scene(play(fen, 'f3h4')), 'f3h4');
    // الوزير على d5 ما كان يوصل g2 إلا بعد ما راح الحصان
    expect(guarded('2kr3r/ppp3pp/1bp2p2/3q1b2/3P4/2P1BN2/P4PPP/R2QR1K1 w - - 1 14')).toBeNull();
    // قلعة على g8 كانت تهاجم g2 قبل نقلته
    expect(guarded('2k3r1/ppp4p/1bp2p2/5b2/3P4/2P1BN2/P4PPP/R2QR1K1 w - - 1 14')?.text).toBe(
      'فعلًا، حصانك على h4 صار يحمي بيدقك على g2.',
    );
  });

  it('«أهاجم»: يسمي ما هاجمته، أو يقول بلطف إنها لم تهاجم', () => {
    expect(replyTo(USER_B, 11, 'attack')[1]).toBe('فعلًا، حصانك على e4 يهاجم حصاني على f6.');
    expect(replyTo(USER_B, 21, 'attack')[1]).toBe('فعلًا، أخذت حصاني على g3.');
    expect(replyTo(USER_A, 16, 'attack')[1]).toBe('الهجوم زين، بس هالنقلة ما هاجمت ولا قطعة لي.');
  });

  it('«ما شفت تهديده»: يسميه، أو يقول إن المشكلة بعد النقلة، أو إنها فرصة', () => {
    // الأهم سمّاه، فلا يعيده
    expect(replyTo(USER_A, 8, 'missed-threat').slice(0, 2)).toEqual([
      'حصانك على f6 كان مهدد من بيدقي على e5، وما عالجته.',
      'هذا هو التهديد اللي ما شفته.',
    ]);
    // السبب غيره: يسمي التهديد بعده
    expect(replyTo(USER_A, 9, 'missed-threat')).toContain('تصير. بيدقي على e5 كان يهدد حصانك على f6.');
    expect(replyTo(USER_B, 11, 'missed-threat')[1]).toBe('ما لقيت تهديد أكيد عليك قبلها. المشكلة طلعت بعد نقلتك.');
    // مهدد على الرقعة، والمحرك يرى أهم منه: لا ينفي
    expect(replyTo(USER_B, 7, 'missed-threat')[1]).toBe(
      'بيدقي على h6 كان يهاجم فيلك على g5. بس هذا ما كان أهم شي هنا.',
    );
  });

  it('بعد أي جواب: الأهم أول جملة، ونفي التهديد آخر شيء', () => {
    const NONE = 'ما لقيت تهديد أكيد عليك قبلها.';
    let [proven, unproven, denied] = [0, 0, 0];
    for (const [record, game] of games) {
      for (const move of game.review.mine.filter(isMistake)) {
        const ply = plyOf(record, move.n);
        const finding = findingAt(game, ply);
        const isProven = finding !== null && finding.kind !== 'reply';
        for (const intent of ['protect', 'attack', 'missed-threat', 'unsure'] as const) {
          const said = replyTo(record, move.n, intent);
          expect(said[0]).toBe(mainPoint(game, ply, 0).text);
          if (isProven) proven += 1;
          else if (finding) {
            unproven += 1;
            expect(said[0]).toMatch(/^أقوى رد عندي: .+ إلى |^أقوى رد عندي: تبييت/);
          }
          const at = said.findIndex((text) => text.startsWith(NONE));
          if (at < 0) continue;
          denied += 1;
          // أول الكلام لا يكون هو، ولا شيء بعده يخفيه «المزيد» فيبقى وحده
          expect(at).toBeGreaterThan(0);
          expect(at).toBe(said.length - 1);
        }
      }
    }
    for (const count of [proven, unproven, denied]) expect(count).toBeGreaterThan(3);
  }, 240_000);

  it('قبل أن تجرّب لا ينكشف الأفضل: لا في السؤال ولا في الرد على أي جواب', () => {
    for (const [record, game] of games) {
      for (const move of game.review.moments) {
        if (!game.review.mine.includes(move) || move.uci === move.bestUci) continue;
        const target = move.bestUci.slice(2, 4);
        const said = [askAbout(game, 0).text];
        for (const intent of ['protect', 'attack', 'missed-threat', 'unsure'] as const) {
          const all = replyTo(record, move.n, intent);
          expect(all.length).toBeGreaterThan(1);
          said.push(...all);
        }
        // أكل على المربع نفسه يذكره السبب، وهو ما خسرته لا ما كان يُلعب
        const mentions = said.filter((text) => new RegExp(`إلى ${target}`).test(text));
        expect(mentions, `${move.n} ${move.san}`).toEqual([]);
      }
    }
  }, 180_000);

  it('الافتتاحية: النتيجة والدقة، ثم الافتتاح، ثم أين انقلبت', () => {
    const [a, c] = [of(USER_A), of(USER_C)];
    if (!USER_A.outcome || !USER_C.outcome) throw new Error('المباراة ناقصة');
    expect(openingTalk(a, USER_A.outcome).map(({ text }) => text)).toEqual([
      'خسرت بالاستسلام بعد 17 نقلة. دقتك 38%، ودقتي 62%.',
      'طلعت من الافتتاح وفرصتك 60%.',
      'انقلبت عند نقلتك 16: فرصتك نزلت من 75% إلى 6%.',
    ]);
    expect(openingTalk(c, USER_C.outcome)[2]?.text).toBe(
      'انقلبت عند نقلتك 44: فرصتك نزلت من 98% إلى 50%.',
    );
    expect(turningPoint(a)).toBe(plyOf(USER_A, 16));
    expect(chancesOf(a)).toHaveLength(USER_A.moves.length + 1);
  });

  it('الختام: درس وعادة، ويذكر «ما شفت تهديده» من مرتين', () => {
    const answers = (count: number): ReviewAnswer[] =>
      Array.from({ length: count }, (_, i) => ({ n: i + 1, intent: 'missed-threat' }));
    const closing = (count: number) => closingTalk(of(USER_A), answers(count)).map(({ text }) => text);
    expect(closing(1)).toEqual([
      'درسك: تركت قطعة بلا حماية مرة.',
      'عادتك الجاية: قبل ما تلعب، شوف وش يقدر ياخذ خصمك.',
    ]);
    expect(closing(2)[1]).toBe(
      'قلت «ما شفت تهديده» مرتين. بعد كل نقلة لي، اسأل نفسك: وش تهدد؟',
    );
    expect(closing(3)[1]).toContain('3 مرات');
  });

  it('لا تتكرر جملة نفسها مرتين متتاليتين، في كل النقلات وفي اللحظات', () => {
    for (const [record, game] of games) {
      const all = game.review.moves.map((_, ply) => talkAbout(game, ply).map(({ text }) => text));
      const moments = game.review.moments.map(({ n }, i) =>
        talkAbout(game, plyOf(record, n), i + 1).map(({ text }) => text),
      );
      for (const talk of [all, moments]) {
        for (const [i, sayings] of talk.entries()) {
          expect(sayings.length).toBeGreaterThan(0);
          for (const text of sayings) expect(talk[i + 1] ?? [], text).not.toContain(text);
          // الفرصة رقم على الشاشة، لا جملة
          expect(sayings.join(' ')).not.toMatch(/فرصتك (كانت|بقيت|ارتفعت)|نزلت فرصتك/);
        }
      }
    }
  }, 180_000);

  it('محاولتك: الأفضل، ونقلتك نفسها، وقريبة، وغلط بسببه من المحرك', async () => {
    const [record, n] = [USER_A, 8];
    const game = of(record);
    const ply = plyOf(record, n);
    const { fenBefore } = game.review.moves[ply]!;
    const comment = async (uci: string) => {
      const after = new Scene(fenBefore).after(uci);
      if (!after) throw new Error(uci);
      return commentOnTry(game, ply, uci, await engine.probe(after.fen), 0);
    };
    expect(await comment('f6h5')).toMatchObject({
      verdict: 'best',
      say: { text: 'صح عليك، هذي هي. حصانك كان بيروح. أنقذته وهددت وزيري على f4.' },
    });
    expect((await comment('g7g5')).say.text).toBe('هذي نفس نقلتك في المباراة. جرّب غيرها.');
    const wrong = await comment('a7a6');
    expect(wrong.verdict).toBe('wrong');
    expect(wrong.say.text).toMatch(/^حصانك على f6 ياخذه بيدقي على e5/);
    // المحرك لا يجيب: حكم بلا سبب
    expect(commentOnTry(game, ply, 'a7a6', null, 0)).toMatchObject({ verdict: 'wrong' });
  });

  it('فرصة فاتتك في محاولتك: تلميح بلا نقلة', () => {
    const game = of(USER_C);
    const ply = plyOf(USER_C, 30);
    const after = written([cp(-900), 'g8f8 c7a7']);
    const comment = commentOnTry(game, ply, 'c1c6', after, 0);
    expect(comment.verdict).toBe('wrong');
    expect(comment.say.text).toBe('اللي فاتك كش مات. جرّب كل كش بعينك.');
  });
});
