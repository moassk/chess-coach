import { describe, expect, it } from 'vitest';
import type { HisMove, MistakeReason, Threat } from '../../src/coach/findings';
import { answerThreat, stopForLoss, stopForThreat, THREAT_GAP, type Stop } from '../../src/coach/stops';
import type { ScenePiece } from '../../src/engine/scene';

const bishop: ScenePiece = { kind: 'b', square: 'c4', color: 'w' };
const knight: ScenePiece = { kind: 'n', square: 'f3', color: 'w' };
const pawn: ScenePiece = { kind: 'p', square: 'b5', color: 'b' };
const threat: Threat = {
  kind: 'threat',
  moved: pawn,
  attacker: pawn,
  target: bishop,
  targets: [bishop, knight],
  cost: 'more',
  focus: ['c4'],
};
const hung: MistakeReason = { kind: 'hung-piece', lost: bishop, taker: pawn, focus: ['c4'] };
const missed: MistakeReason = { kind: 'missed-capture', target: pawn, taker: bishop, focus: ['b5'] };

const ask = (stops: readonly Stop[], n: number, limit = 4, finding: HisMove = threat) =>
  stopForThreat(stops, { n, finding }, limit);
const punish = (
  stops: readonly Stop[],
  n: number,
  uci = 'h2h3',
  limit = 4,
  finding: MistakeReason = hung,
) =>
  stopForLoss(stops, { n, uci, finding }, limit);
/** يطبّق القرار، ويبقى السجل كما هو إذا لم يتوقف. */
const after = (stops: readonly Stop[], decision: readonly Stop[] | null) => decision ?? stops;

describe('حد التوقفات', () => {
  it.each([1, 2, 3, 4])('حد %i: لا يتجاوزه أبدًا، وآخر توقف لنقلة تخسّرك', (limit) => {
    // كل نقلة فيها تهديد ونقلة خاسرة: أكثر ما يمكن
    let stops: readonly Stop[] = [];
    for (let n = 1; n <= 40; n += 1) {
      stops = after(stops, ask(stops, n, limit));
      if (n > 20) stops = after(stops, punish(stops, n, 'h2h3', limit));
    }
    expect(stops).toHaveLength(limit);
    expect(stops.filter(({ kind }) => kind === 'threat')).toHaveLength(limit - 1);
    expect(stops.at(-1)?.kind).toBe('loss');
  });

  it('بلا نقلة خاسرة يبقى توقف لم يُستخدم، ولا يُصرف على سؤال', () => {
    let stops: readonly Stop[] = [];
    for (let n = 1; n <= 40; n += 1) stops = after(stops, ask(stops, n));
    expect(stops).toHaveLength(3);
  });
});

describe('سؤال التهديد', () => {
  it('3 نقلات على الأقل بعد أي توقف قبله', () => {
    const first = ask([], 5) ?? [];
    expect(first).toEqual([{ kind: 'threat', n: 5, returned: [] }]);
    expect(ask(first, 5 + THREAT_GAP - 1)).toBeNull();
    expect(ask(first, 5 + THREAT_GAP)).toHaveLength(2);
    const loss = punish([], 5) ?? [];
    expect(ask(loss, 7)).toBeNull();
    // تراجع اللاعب إلى ما قبل التوقف
    expect(ask(first, 3)).toBeNull();
  });

  it('لغير التهديد لا يسأل', () => {
    expect(ask([], 5, 4, { kind: 'quiet', focus: [] })).toBeNull();
    const took: HisMove = {
      kind: 'took',
      lost: knight,
      taker: { ...pawn, square: 'f3' },
      canRetake: false,
      back: false,
      check: false,
      threat,
      focus: ['f3'],
    };
    expect(ask([], 5, 4, took)).toBeNull();
  });

  it('الجواب: أي قطعة مهددة صح، والغلطة الثانية تشرح', () => {
    expect(answerThreat(threat, 'c4', 0)).toBe('right');
    expect(answerThreat(threat, 'f3', 1)).toBe('right');
    expect(answerThreat(threat, 'e4', 0)).toBe('wrong');
    expect(answerThreat(threat, 'e4', 1)).toBe('explain');
  });
});

describe('نقلة تخسّرك', () => {
  it('بلا فاصل، والنقلة نفسها مرة ثانية تُلعب', () => {
    const first = ask([], 5) ?? [];
    const stopped = punish(first, 5, 'h2h3') ?? [];
    expect(stopped).toHaveLength(2);
    expect(punish(stopped, 5, 'h2h3')).toBeNull();
  });

  it('نقلة ثانية تخسّرك في الموقف نفسه توقف واحد معها، والثالثة تُلعب', () => {
    const one = punish([], 5, 'h2h3') ?? [];
    const two = punish(one, 5, 'a2a3') ?? [];
    expect(two).toEqual([{ kind: 'loss', n: 5, returned: ['h2h3', 'a2a3'] }]);
    expect(punish(two, 5, 'g2g3')).toBeNull();
    // حتى لو كان الحد قد انتهى: الموقف نفسه محسوب
    expect(punish(one, 5, 'a2a3', 1)).toHaveLength(1);
    expect(punish(one, 6, 'a2a3', 1)).toBeNull();
  });

  it('فرصة فاتتك أو نقلة جيدة: لا يوقف', () => {
    expect(punish([], 5, 'h2h3', 4, missed)).toBeNull();
    expect(stopForLoss([], { n: 5, uci: 'h2h3', finding: null }, 4)).toBeNull();
    const better = { kind: 'better-exists', focus: [] } as const;
    expect(stopForLoss([], { n: 5, uci: 'h2h3', finding: { ...better, focus: [] } }, 4)).toBeNull();
  });
});
