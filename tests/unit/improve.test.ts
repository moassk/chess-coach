import { describe, expect, it } from 'vitest';
import { improvements, thinkAbout } from '../../src/coach/improve';
import type { Danger } from '../../src/coach/hisMove';
import { Scene, type ScenePiece } from '../../src/engine/scene';
import { cp, linesOf, play, type Line } from '../coach/lines';

/** الصورة 02: وسط هادي بعد افتتاح إيطالي. */
const ITALIAN = 'r1bq1rk1/bpp2pp1/p1np1n1p/4p3/4P3/1BPP1N1P/PP1N1PP1/R1BQ1RK1 w - - 0 11';
const full = (fen: string) => (fen.split(' ').length > 3 ? fen : `${fen} - - 0 9`);

function improve(position: string, ...lines: Line[]) {
  const fen = full(position);
  for (const [, pv] of lines) play(fen, pv);
  return improvements(new Scene(fen), linesOf(...lines));
}

describe('أي قطعة تقدر تحسّن مكانها؟', () => {
  it('الصورة 02: القلعة على f1 نايمة، ومن e1 تحمي e4 ونقلاتها أكثر', () => {
    const [rook, knight] = improve(ITALIAN, [cp(25), 'f1e1'], [cp(15), 'd2c4'], [cp(18), 'a2a4']);
    expect(rook).toMatchObject({
      piece: { kind: 'r', square: 'f1' },
      to: 'e1',
      moves: 1,
      sleeping: true,
    });
    expect(rook?.benefits).toContainEqual({ kind: 'more-moves', before: 1, after: 3 });
    expect(rook?.benefits).toContainEqual({
      kind: 'protects',
      piece: { kind: 'p', square: 'e4', color: 'w' },
      alone: false,
    });
    expect(knight).toMatchObject({ piece: { kind: 'n', square: 'd2' }, to: 'c4', sleeping: true });
  });

  it('كل فائدة وحدها', () => {
    const open = improve('6k1/3p1pp1/8/8/8/8/3P1PP1/R5K1 w', [cp(0), 'a1c1']);
    // العمود a مفتوح أصلًا، فالانتقال إلى c ليس فائدة
    expect(open[0]?.benefits.map(({ kind }) => kind)).not.toContain('open-file');
    const file = improve('6k1/p2p1pp1/8/8/8/8/P2P1PP1/R5K1 w', [cp(0), 'a1c1']);
    expect(file[0]?.benefits[0]).toEqual({ kind: 'open-file' });
    const guard = improve('6k1/5pp1/8/8/4P3/8/5PP1/3Q2K1 w', [cp(0), 'd1e2']);
    expect(guard[0]?.benefits[0]).toMatchObject({ kind: 'protects', alone: true, piece: { square: 'e4' } });
    const home = improve('6k1/5pp1/8/8/8/8/5PP1/1N4K1 w', [cp(0), 'b1c3']);
    expect(home[0]?.benefits.map(({ kind }) => kind)).toEqual(['leaves-home', 'more-moves']);
    // القلعة على g8 ليست في مكانها الأول، والحصان الأسود على g8 في مكانه
    const black = improve('4k1n1/5pp1/8/8/8/8/5PP1/6K1 b', [cp(0), 'g8f6']);
    expect(black[0]?.benefits[0]).toEqual({ kind: 'leaves-home' });
  });

  it('«نايمة» فقط إذا نقلاتها 3 أو أقل', () => {
    const [knight] = improve('6k1/5pp1/8/8/8/1N6/5PP1/6K1 w', [cp(0), 'b3d4']);
    expect(knight).toMatchObject({ moves: 6, sleeping: false });
    const [corner] = improve('6k1/5pp1/8/8/8/8/5PP1/N5K1 w', [cp(0), 'a1b3']);
    expect(corner).toMatchObject({ moves: 2, sleeping: true });
  });

  it.each<[string, string, Line[]]>([
    ['فرقها عن الأفضل 5% أو أكثر', ITALIAN, [[cp(80), 'a2a4'], [cp(20), 'f1e1']]],
    ['بيدق', ITALIAN, [[cp(20), 'a2a4']]],
    ['ملك', ITALIAN, [[cp(20), 'g1h1']]],
    ['أكل قطعة', '6k1/5pp1/8/3p4/8/2N5/5PP1/6K1 w', [[cp(300), 'c3d5']]],
    ['تعطي كشًا', '6k1/6p1/8/8/3N4/8/5PP1/3Q2K1 w', [[cp(300), 'd1b3']]],
    ['ينوكل ببيدق', '6k1/4ppp1/8/8/4N3/8/5PP1/6K1 w', [[cp(20), 'e4d6']]],
    // الفيل يرجع من الوسط إلى الزاوية: نقلات أقل، ولا يحمي شيئًا جديدًا
    ['لا فائدة مثبتة', '6k1/5pp1/8/8/3B4/8/5PP1/6K1 w', [[cp(20), 'd4a7']]],
  ])('لا تُقبل: %s', (_, fen, lines) => {
    expect(improve(fen, ...lines)).toEqual([]);
  });
});

const NO_DANGER: Danger = { mates: [], pieces: [], none: true };
const threatens = (piece: ScenePiece): Danger => ({
  mates: [],
  pieces: [{ piece, attacker: piece }],
  none: false,
});

describe('ترتيب أسئلة «وش أسوي؟»', () => {
  const FREE = '6k1/5ppp/1q6/3N4/8/8/5PPP/6K1 w - - 0 9';
  const lines = linesOf([cp(800), 'd5b6'], [cp(0), 'd5c3']);
  it('التهديد أولًا، ثم الأكل المجاني، ثم تحسين المكان', () => {
    const position = new Scene(FREE);
    const knight = position.at('d5');
    if (!knight) throw new Error('الحصان غير موجود');
    expect(thinkAbout(position, lines, threatens(knight))).toEqual({
      step: 1,
      mates: [],
      targets: [knight],
    });
    expect(thinkAbout(position, lines, NO_DANGER)).toMatchObject({
      step: 2,
      targets: [{ square: 'b6' }],
      back: false,
    });
    // أكل على b6 للتو: رد، وليس أكلًا مجانيًا
    expect(thinkAbout(position, lines, NO_DANGER, 'b6')).toMatchObject({ step: 2, back: true });
    const quiet = thinkAbout(new Scene(ITALIAN), linesOf([cp(25), 'f1e1']), NO_DANGER);
    expect(quiet).toMatchObject({ step: 3, improvements: [{ to: 'e1' }] });
  });

  it('أكل يراه المحرك فخًا، أو يخسّر على الرقعة، ليس مجانيًا', () => {
    const trap = linesOf([cp(300), 'd5c3'], [cp(-200), 'd5b6']);
    expect(thinkAbout(new Scene(FREE), trap, NO_DANGER).step).toBe(3);
    const guarded = new Scene('6k1/p4ppp/1n6/3N4/8/8/5PPP/6K1 w - - 0 9');
    expect(thinkAbout(guarded, linesOf([cp(0), 'd5b6']), NO_DANGER).step).toBe(3);
  });
});
