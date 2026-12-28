import { describe, expect, it } from 'vitest';
import { thinkAbout } from '../../src/coach/improve';
import { dangerOf } from '../../src/coach/hisMove';
import { ThinkSession } from '../../src/coach/thinking';
import { Scene } from '../../src/engine/scene';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { cp, linesOf } from '../coach/lines';
import { QUIET_SCRIPT, THREAT_SCRIPT } from '../training';

function session(fen: string, wide: PositionLines, ifPass: PositionLines | null = null) {
  const position = new Scene(fen);
  const danger = dangerOf(position, wide, ifPass);
  const think = thinkAbout(position, wide, danger);
  return new ThinkSession({ position, wide, threats: danger.pieces, think });
}
const answers = (think: ThinkSession) => think.state.view.steps.map(({ answer }) => answer);
const text = (think: ThinkSession) => think.state.speech.text;

const [QUIET_FEN = '', QUIET_LINES = []] = Object.entries(QUIET_SCRIPT.probes)[0] ?? [];
const QUIET_PASS = Object.values(QUIET_SCRIPT.probes)[1] ?? [];
const quiet = () => session(QUIET_FEN, QUIET_LINES, QUIET_PASS);

/** بعد 5...b5: البيدق يهدد الفيل على c4. */
const THREAT_FEN = 'r1bqkbnr/2p2ppp/p1np4/1p2p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1 w kq - 0 6';
const threatened = () =>
  session(
    THREAT_FEN,
    THREAT_SCRIPT.probes[THREAT_FEN] ?? [],
    linesOf([cp(567), 'b5c4 d3c4 f8e7 b1c3']),
  );

/** الحصان على d5 ياخذ وزيرًا على b6 بلا حماية. */
const FREE = '6k1/5ppp/1q6/3N4/8/7P/5PP1/6K1 w - - 0 9';
const free = () =>
  session(FREE, linesOf([cp(800), 'd5b6'], [cp(0), 'd5c3']), linesOf([cp(-700), 'b6b1 g1h2']));

describe('1. فيه تهديد عليّ؟', () => {
  it('يقف هنا، والجواب الصحيح يسمي المهاجم وقطعتك', () => {
    const think = threatened();
    expect(text(think)).toBe('قبل الخطة، فيه قطعة لك مهددة. وينها؟');
    expect(answers(think)).toEqual(['جاوب على الرقعة', '', '', '']);
    expect(think.state).toMatchObject({ asking: true, focus: [], view: { current: 1 } });
    think.answer('c4');
    expect(text(think)).toBe('صح عليك. بيدقي على b5 يهدد فيلك على c4. عالجه قبل أي خطة.');
    expect(think.state).toMatchObject({ asking: false, focus: ['c4'] });
    expect(answers(think)).toEqual(['نعم', '', '', '']);
    expect(think.threatResult).toEqual({ right: true, wrongTaps: 0 });
  });

  it('غلطة: تلميح بلا اسم قطعتك. غلطتان: الجواب', () => {
    const think = threatened();
    think.answer('f3');
    expect(text(think)).toBe('مو هذي. شوف بيدقي على b5، وش يضرب؟');
    expect(think.state.asking).toBe(true);
    think.answer('e4');
    expect(text(think)).toBe('بيدقي على b5 يهدد فيلك على c4. عالجه قبل أي خطة.');
    expect(think.threatResult).toEqual({ right: false, wrongTaps: 2 });
    // بعد الجواب لا تغيّر الضغطات شيئًا
    const { state } = think;
    think.answer('c4');
    expect(think.state).toBe(state);
  });

  it('المحرك لا يؤكد التهديد: لا يقول إن عليك تهديدًا', () => {
    const calm = session(THREAT_FEN, linesOf([cp(92), 'c4d5 g8e7']), linesOf([cp(-90), 'g8f6 c4d5']));
    // ولا ينفيه أيضًا: القطعة مهددة على الرقعة
    expect(answers(calm)[0]).toBe('مو أكيد');
    expect(text(calm)).not.toMatch(/تهديد|مهددة/);
  });

  it('أنت في كش: هذا أول شيء، بلا أسئلة', () => {
    const think = session('6k1/5ppp/8/8/8/8/4rPPP/r5K1 w - - 0 9', linesOf([cp(-900), 'g1h1']));
    expect(text(think)).toBe('ملكك في كش، وهذا أول شي. شوف كل نقلة تحميه.');
    expect(think.state).toMatchObject({ asking: false, view: { current: 1 } });
  });
});

describe('2. فيه أكل مجاني؟', () => {
  it('الأول «لا»، والجواب قطعته', () => {
    const think = free();
    expect(text(think)).toBe('ما فيه تهديد عليك، وفيه أكل مجاني. وينه؟');
    expect(answers(think)).toEqual(['لا', 'جاوب على الرقعة', '', '']);
    think.answer('b6');
    expect(text(think)).toBe('صح عليك. وزيري على b6 تقدر تاخذه وتكسب.');
    expect(think.state).toMatchObject({ asking: false, focus: ['b6'] });
  });

  it('غلطة: تلميح. و«ليش؟» الجواب', () => {
    const think = free();
    think.answer('f7');
    expect(text(think)).toBe('مو هذي. دوّر قطعة لي تقدر تاخذها وتكسب.');
    think.explain();
    expect(text(think)).toBe('وزيري على b6 تقدر تاخذه وتكسب.');
    expect(think.threatResult).toBeNull();
  });
});

describe('3 و4. القطعة ومكانها', () => {
  it('موقف الصورة 02: القلعة، ثم e1', () => {
    const think = quiet();
    expect(text(think)).toBe('ما فيه تهديد عليك. أي قطعة تقدر تحسّن مكانها؟');
    expect(answers(think)).toEqual(['لا', 'لا', 'جاوب على الرقعة', '']);
    think.answer('f1');
    expect(text(think)).toBe('صح. قلعتك على f1 نايمة، ما لها إلا نقلة وحدة. وين أحسن مكان لها؟');
    expect(think.state).toMatchObject({ asking: true, view: { current: 4, chosen: 'f1' } });
    expect(answers(think)).toEqual(['لا', 'لا', 'f1', 'جاوب على الرقعة']);
    think.answer('e1');
    expect(text(think)).toMatch(/^زين\. من e1/);
    expect(answers(think)[3]).toBe('e1');
    expect(think.state.asking).toBe(false);
  });

  it('يقبل أي قطعة لها جواب، وتقدر تغيّرها', () => {
    const think = quiet();
    think.answer('b3');
    expect(think.state.view.chosen).toBe('b3');
    think.answer('d2');
    expect(think.state.view.chosen).toBe('d2');
    think.answer('c4');
    expect(think.state.asking).toBe(false);
  });

  it('قطعة بلا جواب: تلميح، ثم يدلك على قطعة ويكمل السؤال الرابع', () => {
    const think = quiet();
    // مربع فاضي وقطعته ليسا جوابًا
    const { state } = think;
    think.answer('e2');
    think.answer('c6');
    expect(think.state).toBe(state);
    think.answer('d1');
    expect(text(think)).toBe('ما لقيت لها مكان أحسن الحين. شوف غيرها.');
    think.answer('g2');
    expect(text(think)).toBe('شوف قلعتك على f1. وين أحسن مكان لها؟');
    expect(think.state).toMatchObject({ asking: true, view: { current: 4, chosen: 'f1' } });
  });

  it('مكان غلط: تلميح، ثم الجواب', () => {
    const think = quiet();
    think.answer('f1');
    think.answer('h5');
    expect(text(think)).toBe('فيه مكان أحسن من هذا. جرّب ثاني.');
    think.answer('g5');
    expect(text(think)).toMatch(/^من e1/);
    expect(think.state.asking).toBe(false);
  });

  it('نقلة قريبة من الأفضل بلا فائدة مثبتة: لا يقول إن غيرها أحسن', () => {
    // Ba4 تفرق عن الأفضل أقل من 5%، ولا نثبت لها فائدة
    const think = quiet();
    think.answer('b3');
    think.answer('a4');
    expect(text(think)).toBe('نقلة سليمة، لكن ما لقيت لها فائدة أكيدة. جرّب ثاني.');
  });

  it('لا قطعة مثبتة: يقول الحقيقة ولا يسأل', () => {
    const think = session('6k1/5pp1/8/8/3B4/8/5PP1/6K1 w - - 0 9', linesOf([cp(20), 'd4a7']));
    expect(text(think)).toMatch(/^ما لقيت قطعة أكيد/);
    expect(think.state).toMatchObject({ asking: false, view: { current: 3 } });
  });
});
