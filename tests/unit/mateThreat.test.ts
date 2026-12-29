import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { abuSalehExplains, abuSalehSays, askedWords } from '../../src/coach/abuSaleh';
import { commentOnRound, type Round } from '../../src/coach/comment';
import { findMistake } from '../../src/coach/explain';
import { dangerOf, passPosition, readHisMove } from '../../src/coach/hisMove';
import { thinkAbout } from '../../src/coach/improve';
import { stopForThreat, type Stop } from '../../src/coach/stops';
import { ThinkSession } from '../../src/coach/thinking';
import { mateThreats } from '../../src/coach/threats';
import { closingTalk } from '../../src/coach/talk/gameTalk';
import type { TalkGame } from '../../src/coach/talk/game';
import { playedTalk, talkAbout } from '../../src/coach/talk/moveTalk';
import { commentOnTry, reply, type Intent } from '../../src/coach/talk/question';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { UciEngine } from '../../src/engine/stockfish/uci';
import { ANSWER_AFTER_MS } from '../../src/coach/trainer';
import { cp, linesOf, play } from '../coach/lines';
import { asMaps, training } from '../coach/training';
import { talkGameOf } from '../coach/talkGame';
import { analyzeGame, loadStockfish } from '../engine/stockfish';
import { MATE_FEN, MATE_MOVES, MATE_SCRIPT } from '../training';

const matesOf = (fen: string) => mateThreats(new Scene(fen)).map(({ san }) => san);

/** اللاعب بالأبيض، وقلعة الخصم على e8 تنزل إلى e1. */
const BACK_RANK = '4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 20';
/** الموقف نفسه واللاعب بالأسود. */
const BACK_RANK_BLACK = '6k1/r4ppp/8/8/8/8/5PPP/4R1K1 b - - 0 20';

describe('كش مات في نقلة لو مرّرت دورك: من الرقعة', () => {
  it.each([
    ['مثال المستخدم: الوزير أو الفيل إلى f2', MATE_FEN, ['Qxf2#', 'Bxf2#']],
    ['الصف الأخير', BACK_RANK, ['Re1#']],
    ['وأنت بالأسود', BACK_RANK_BLACK, ['Re8#']],
    ['بيدق يترقى: قطعة وحدة، لا أربع', '6k1/5ppp/8/8/8/8/3p1PPP/R5K1 w - - 0 20', []],
    ['بيدق يترقى بكش مات', '6k1/5ppp/8/8/8/8/3p1PPP/6K1 w - - 0 20', ['d1=Q#']],
  ])('%s', (_, fen, mates) => {
    expect(matesOf(fen)).toEqual(mates);
  });

  it.each([
    ['الفيل ما وصل: f2 يحميها الملك', 'rnb1kbnr/pppp1ppp/8/4p3/7q/3P3P/PPPNPPP1/R1BQKBNR w KQkq - 2 3'],
    ['الملك له e2 يهرب لها', 'rnb1k1nr/pppp1ppp/8/2b1p3/7q/3PP2P/PPP2PP1/RNB1KBNR w KQkq - 3 4'],
    ['للملك مهرب على h2', '4r1k1/5ppp/8/8/8/7P/R4PP1/6K1 w - - 0 20'],
    ['قلعتك تحمي الصف الأخير', '4r1k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 20'],
    ['عمود القلعة مسدود', '4r1k1/5ppp/8/8/4N3/8/R4PPP/6K1 w - - 0 20'],
    ['القلعة مربوطة بملكه', '4k3/4r3/8/8/8/8/R3QPPP/6K1 w - - 0 20'],
    ['جمود: المباراة انتهت', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 20'],
    ['أنت في كش: لا تمرير', '6k1/5ppp/8/8/8/8/R4PPP/4r1K1 w - - 0 20'],
  ])('لا مات: %s', (_, fen) => {
    expect(matesOf(fen)).toEqual([]);
  });
});

describe('نقلته', () => {
  const AFTER_ND2 = 'rnb1kbnr/pppp1ppp/8/4p3/7q/3P3P/PPPNPPP1/R1BQKBNR b KQkq - 2 3';
  const now = linesOf([cp(20), 'g2g3 h4d8 e2e4']);
  const his = { fenBefore: AFTER_ND2, uci: 'f8c5' };

  it('تهديد المات يسبق كل شيء، ولا يحتاج المحرك ليثبته', () => {
    expect(passPosition({ ...his, yours: null })).toBeNull();
    const move = readHisMove({ ...his, yours: null, now, ifPass: null });
    expect(move).toMatchObject({ kind: 'mate-threat', focus: ['h4', 'f2'] });
    // تنبيهه بلا مربع، و«ليش؟» يكشفه
    for (const variant of [0, 1, 2]) expect(abuSalehSays(move, variant)).not.toMatch(/[a-h][1-8]|هادية/);
    expect(abuSalehExplains(move).text).toBe('لو تركتني: الوزير إلى f2، كش مات.');
  });

  it('يسبق الأكل وتهديد قطعة', () => {
    // القلعة تاخذ حصانًا على e3، ومنها تهدد الصف الأخير
    const took = readHisMove({
      fenBefore: '4r1k1/5ppp/8/8/8/4N3/R4PPP/6K1 b - - 0 20',
      uci: 'e8e3',
      yours: null,
      now: linesOf([cp(500), 'f2e3 g7g6']),
      ifPass: null,
    });
    expect(took.kind).toBe('mate-threat');
  });

  it('نقلة بعدها لا مات: كما كانت', () => {
    const move = readHisMove({
      fenBefore: '4r1k1/5pp1/7p/8/8/7P/R4PP1/6K1 b - - 0 20',
      uci: 'g7g6',
      yours: null,
      now: linesOf([cp(0), 'a2a7']),
      ifPass: linesOf([cp(0), 'g8g7 a2a7']),
    });
    expect(move.kind).toBe('quiet');
  });

  it('يعلّق به «هادي» و«يسولف»، وفي موقف محسوم أيضًا', () => {
    const round: Round = { yours: null, his, now, ifPass: null };
    expect(commentOnRound(round, 'calm')?.kind).toBe('mate-threat');
    const decided = { ...round, now: linesOf([cp(1500), 'g2g3 h4d8 e2e4']) };
    expect(commentOnRound(decided, 'chatty')?.kind).toBe('mate-threat');
  });

  it('محسوب من التوقفات، وبنفس الحد والفاصل', () => {
    const finding = readHisMove({ ...his, yours: null, now, ifPass: null });
    const at = (n: number, stops: Stop[], limit = 4) => stopForThreat(stops, { n, finding }, limit);
    const stop: Stop = { kind: 'threat', n: 4, returned: [] };
    expect(at(4, [])).toEqual([stop]);
    expect(at(6, [stop])).toBeNull();
    expect(at(7, [stop])).toHaveLength(2);
    expect(at(7, [stop], 2)).toBeNull();
  });
});

describe('«تركت التهديد»', () => {
  const before = linesOf([cp(20), 'g2g3 h4d8 e2e4'], [cp(9), 'd2e4 c5b6']);
  const mated: PositionLines = [{ score: { mate: 1 }, pv: ['c5f2'] }];

  it('نقلة ما وقفته: السبب باسمه', () => {
    const found = findMistake({ fenBefore: MATE_FEN, uci: 'a2a3', before, after: mated });
    expect(found).toMatchObject({ kind: 'ignored-mate', threat: { uci: 'h4f2' }, focus: ['e1'] });
    expect(found && found.kind !== 'reply' && abuSalehSays(found)).toBe(
      'كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f2.',
    );
  });

  it('نقلة توقفه ليست منها', () => {
    const after = linesOf([cp(150), 'h4e7 e2e4']);
    expect(findMistake({ fenBefore: MATE_FEN, uci: 'd2e4', before, after })?.kind).toBe('reply');
  });

  it('مات جديد فتحته نقلتك: «سمحت»، لا «تركت»', () => {
    // قلعتك على a1 كانت تحمي الصف الأخير
    const fenBefore = '4r1k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 20';
    const after: PositionLines = [{ score: { mate: 1 }, pv: ['e8e1'] }];
    const lines = linesOf([cp(0), 'g1f1 g7g6']);
    expect(findMistake({ fenBefore, uci: 'a1a7', before: lines, after })?.kind).toBe('allowed-mate');
  });

  it('المات قادم مهما لعبت: النقلة ليست السبب', () => {
    const lost: PositionLines = [{ score: { mate: -2 }, pv: ['g2g3', 'c5f2'] }];
    expect(findMistake({ fenBefore: MATE_FEN, uci: 'a2a3', before: lost, after: mated })?.kind).toBe('reply');
  });
});

describe('سؤال التدريب', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const setup = (limit = 4) =>
    training({
      moves: MATE_MOVES,
      playerColor: 'w',
      // الرد يُطلب مع النقلة التي رجعت أيضًا
      replies: [...MATE_SCRIPT.replies, 'h4e7'],
      script: asMaps(MATE_SCRIPT),
      limit,
    });
  const ASK = 'انتبه لملكك. من وين أهدد بكش مات؟';

  it.each(['h4', 'c5', 'f2'])('%s جواب صحيح، ولا يكشف النقلة', async (square) => {
    const { trainer, playAndRead } = setup();
    await playAndRead('b1d2');
    expect(trainer.view).toMatchObject({
      asking: true,
      focus: [],
      speech: { text: ASK, more: 'اضغط القطعة أو المربع' },
    });
    trainer.answer(square);
    expect(trainer.view).toMatchObject({ asking: false, focus: [square] });
    expect(trainer.view.speech.text).toBe('صح عليك. من هنا أهدد بكش مات.');
    expect(trainer.log).toEqual({
      stops: [{ kind: 'threat', n: 4, returned: [] }],
      questions: [{ n: 4, right: true, wrongTaps: 0 }],
    });
    await trainer.why();
    expect(trainer.view.speech.text).toBe('لو تركتني: الوزير إلى f2، كش مات.');
  });

  it('غلطة: تلميح بلا مربع. غلطتان، أو «ليش؟»: النقلة', async () => {
    const wrong = setup();
    await wrong.playAndRead('b1d2');
    wrong.trainer.answer('e8');
    expect(wrong.trainer.view.asking).toBe(true);
    expect(wrong.trainer.view.speech.text).toBe('مو من هنا. دوّر كش لي ما لملكك منه مهرب.');
    wrong.trainer.answer('a8');
    expect(wrong.trainer.view).toMatchObject({ asking: false, focus: ['h4', 'f2'] });
    expect(wrong.trainer.view.speech.text).toBe('لو تركتني: الوزير إلى f2، كش مات.');
    expect(wrong.trainer.log.questions).toEqual([{ n: 4, right: false, wrongTaps: 1 }]);

    const why = setup();
    await why.playAndRead('b1d2');
    await why.trainer.why();
    expect(why.trainer.view.speech.text).toBe('لو تركتني: الوزير إلى f2، كش مات.');
  });

  it('وصل الحد: ينبّه بجملة بلا توقف ولا مربع', async () => {
    const { trainer, playAndRead } = setup(1);
    await playAndRead('b1d2');
    expect(trainer.view).toMatchObject({ asking: false, focus: [] });
    expect(trainer.view.speech.text).toBe('انتبه لملكك. أهدد بكش مات في نقلة.');
    expect(trainer.log.stops).toEqual([]);
  });

  it('تتركه: يوقفك ويعرض المات. توقفه: تكمل', async () => {
    const { trainer, match, play: move, playAndRead, punished } = setup();
    await playAndRead('b1d2');
    trainer.answer('h4');
    await move('a2a3');
    expect(match.view.stopped).toBe(true);
    expect(trainer.view.speech.text).toBe('كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f2.');
    await punished();
    expect(match.view.moves).toHaveLength(6);
    await move('g2g3');
    expect(match.view).toMatchObject({ stopped: false });
    expect(match.view.moves).toHaveLength(8);
    expect(trainer.view.speech.text).not.toMatch(/كش مات/);
  });

  it('«وش أسوي؟»: السؤال الأول يشمله، وبعد إقفالها يرجع السؤال', async () => {
    const { trainer, playAndRead, pass } = setup();
    await playAndRead('b1d2');
    await trainer.think();
    expect(trainer.view).toMatchObject({ asking: true, think: { current: 1 }, speech: { text: ASK } });
    await trainer.think();
    expect(trainer.view).toMatchObject({ asking: true, think: null, speech: { text: ASK } });
    await trainer.think();
    await pass(ANSWER_AFTER_MS);
    trainer.answer('f2');
    expect(trainer.view.think?.steps[0]?.answer).toBe('نعم');
    expect(trainer.view.speech.text).toBe('صح عليك. من هنا أهدد بكش مات. وقّفه قبل أي خطة.');
    expect(trainer.log.questions).toEqual([{ n: 4, right: true, wrongTaps: 0 }]);
  });
});

describe('لا ينفي التهديد إلا بعد فحص القطع والمات', () => {
  const session = (fen: string, wide: PositionLines, ifPass: PositionLines | null) => {
    const position = new Scene(fen);
    const danger = dangerOf(position, wide, ifPass);
    return new ThinkSession({
      position,
      wide,
      threats: danger.pieces,
      think: thinkAbout(position, wide, danger),
    });
  };
  /** الملك له مهرب على h2: بدونه وزيره يهدد بكش مات على b1. */
  const FREE = '6k1/5ppp/1q6/3N4/8/7P/5PP1/6K1 w - - 0 9';
  const wide = linesOf([cp(800), 'd5b6'], [cp(0), 'd5c3']);
  const said = (one: ThinkSession) => [one.state.speech.text, one.state.view.steps[0]?.answer];

  it('الموقف نفسه بلا مهرب للملك: يسأل عن المات أولًا، لا عن الأكل المجاني', () => {
    const one = session(FREE.replace('7P/5PP1', '8/5PPP'), wide, linesOf([cp(-800), 'b6b1']));
    expect(said(one)).toEqual(['انتبه لملكك. من وين أهدد بكش مات؟', 'جاوب على الرقعة']);
  });

  it('المحرك أكد أن تمرير دورك لا يكلّفك', () => {
    expect(said(session(FREE, wide, linesOf([cp(-800), 'b6b1'])))).toEqual([
      'ما فيه تهديد عليك، وفيه أكل مجاني. وينه؟',
      'لا',
    ]);
  });

  it.each([
    ['تمرير دورك يكلّفك 10% أو أكثر', linesOf([cp(-100), 'b6b1'])],
    ['يهدد بكش مات أبعد من نقلة', [{ score: { mate: 3 }, pv: ['b6b1'] }] as PositionLines],
    ['بلا جواب', null],
  ])('%s: لا ينفي', (_, ifPass) => {
    expect(said(session(FREE, wide, ifPass))).toEqual(['فيه أكل مجاني. وينه؟', 'مو أكيد']);
  });

  it('قطعة مهددة على الرقعة والمحرك ما أكدها: لا ينفي ولا يثبت', () => {
    // الحصان على c3 يقدر ياخذه البيدق، والفوز لك محسوم فلا تنقص فرصتك
    const fen = '6k1/5ppp/8/8/3p4/2N5/Q4PPP/6K1 w - - 0 9';
    const one = session(fen, linesOf([cp(1500), 'a2a8']), linesOf([cp(-1200), 'd4c3']));
    expect(one.state.speech.text).not.toContain('ما فيه تهديد');
    expect(one.state.view.steps[0]?.answer).toBe('مو أكيد');
  });
});

describe('المحرك الحقيقي', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 30_000);

  it('مثال المستخدم من أوله: يسأل بعد 3...Bc5، ولا يقول «نقلة هادية»', async () => {
    const fenBefore = 'rnb1kbnr/pppp1ppp/8/4p3/7q/3P3P/PPPNPPP1/R1BQKBNR b KQkq - 2 3';
    const now = (await engine.probe(play(fenBefore, 'f8c5'))) as PositionLines;
    const move = readHisMove({ fenBefore, uci: 'f8c5', yours: null, now, ifPass: null });
    if (move.kind !== 'mate-threat') throw new Error(move.kind);
    expect(askedWords(move).ask().text).toBe('انتبه لملكك. من وين أهدد بكش مات؟');
  });

  describe('في المناقشة', () => {
    const games = new Map<string, TalkGame>();
    /** المباراة إلى نقلتك الرابعة، ثم هذه. */
    const talkOf = async (moves: string, playerColor: 'w' | 'b' = 'w') => {
      const played = moves.split(' ');
      const found =
        games.get(moves) ??
        (await talkGameOf(
          engine,
          { moves: played, playerColor, strength: 700, coachId: 'abu-saleh' },
          await analyzeGame(played, engine),
        ));
      games.set(moves, found);
      return found;
    };
    const IGNORED = 'd2d3 e7e5 h2h3 d8h4 b1d2 f8c5 a2a3 h4f2';
    const STOPPED = 'd2d3 e7e5 h2h3 d8h4 b1d2 f8c5 g2g3 h4e7';
    const texts = (game: TalkGame, ply: number, variant = 0) =>
      talkAbout(game, ply, variant).map(({ text }) => text);
    const played = (game: TalkGame, ply: number, variant = 0) =>
      playedTalk(game, ply, variant).map(({ text }) => text);
    const answer = (game: TalkGame, ply: number, intent: Intent) =>
      reply(game, ply, intent, 0).map(({ text }) => text);

    it('نقلته: يقول التهديد، ولا يقول «هادية»', async () => {
      const game = await talkOf(IGNORED);
      expect(played(game, 5, 0)).toEqual(['هنا أهدد بكش مات في نقلة: الوزير إلى f2.']);
      expect(played(game, 5, 1)).toEqual(['ملكك في خطر: الوزير إلى f2، كش مات لو تركتني.']);
    });

    it('تركته: هو السبب، والأفضل يوقفه', async () => {
      const game = await talkOf(IGNORED);
      const [reason, best] = texts(game, 6);
      expect(reason).toBe('كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f2.');
      expect(best).toMatch(/يوقف كش المات\.$/);
      expect(texts(game, 6).join()).not.toContain('وقبلها');
      expect(closingTalk(game, [])[0]?.text).toBe('درسك: تركت تهديد كش مات مرة.');
    });

    it('جوابك عليه', async () => {
      const game = await talkOf(IGNORED);
      expect(answer(game, 6, 'missed-threat').slice(0, 2)).toEqual([
        'كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f2.',
        'هذا هو التهديد اللي ما شفته.',
      ]);
      expect(answer(game, 6, 'protect')[1]).toBe(
        'اللي احتاج حماية هو ملكك، ونقلتك ما حمته: كنت أهدد بكش مات.',
      );
      const after = await engine.probe(play(MATE_FEN, 'b2b3'));
      expect(commentOnTry(game, 6, 'b2b3', after, 0)).toMatchObject({
        verdict: 'wrong',
        say: { text: 'كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f2.' },
      });
      expect(commentOnTry(game, 6, 'g2g3', null, 0).say.text).toMatch(/يوقف كش المات\.$/);
    });

    it('وقفته: يمدحها، ولا يقول «تركت»', async () => {
      const game = await talkOf(STOPPED);
      expect(texts(game, 6)[0]).toBe('وقفت كش المات اللي كنت أهدد فيه.');
      expect(answer(game, 6, 'protect')[1]).toBe('فعلًا، حميت ملكك: كنت أهدد بكش مات، ووقفته.');
    });

    it('خطأ أوقف المات وفيه خسارة ثانية: «وقبلها كنت أهدد بكش مات»', async () => {
      // 4.Ndf3 تفتح d2 للملك، فأخذ f2 كش وليس كش مات
      const game = await talkOf('d2d3 e7e5 h2h3 d8h4 b1d2 f8c5 d2f3 h4f2 e1d2 b8c6');
      expect(texts(game, 6)).toEqual([
        'خسرت بيدقك على f2، وموقفك صار أضعف كمان.',
        'وقبلها كنت أهدد بكش مات: الوزير إلى f2.',
        'الأفضل كان البيدق إلى g3: يوقف كش المات.',
      ]);
    });

    it('وأنت بالأسود: مات نابليون', async () => {
      const game = await talkOf('e2e4 e7e5 f1c4 b8c6 d1h5 f8c5 h5f7', 'b');
      expect(played(game, 4)).toEqual(['هنا أهدد بكش مات في نقلة: الوزير إلى f7.']);
      expect(texts(game, 5)[0]).toBe('كنت أهدد بكش مات في نقلة، وما وقفته: الوزير إلى f7.');
    });

    it('نقلتك تهدد بكش مات: «أهاجم» صحيح، ولا يقول «ما هددت شي»', async () => {
      const game = await talkOf('e2e4 e7e5 f1c4 b8c6 d1h5 d8e7');
      expect(answer(game, 4, 'attack')[1]).toBe('فعلًا، نقلتك تهدد بكش مات في نقلة.');
    });
  });
});
