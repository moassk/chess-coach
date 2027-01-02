import {
  abuSalehExplains,
  abuSalehSays,
  ALARM_WORDS,
  askedWords,
  BEFORE_FIRST_MOVE,
  MATE_HINT,
  THINK_WORDS,
  TRAINING_WORDS,
  type Speech,
} from '../../src/coach/abuSaleh';
import type { Goal } from '../../src/coach/plan/goal';
import type { VoidReason } from '../../src/coach/plan/progress';
import { PLAN_WORDS, planText, VOID_TEXT } from '../../src/coach/plan/words';
import { isThreat, type AskedThreat } from '../../src/coach/stops';
import type { HisMove } from '../../src/coach/findings';
import type { Benefit, Improvement } from '../../src/coach/improve';
import type { PieceCode } from '../../src/engine/fen';
import type { ScenePiece } from '../../src/engine/scene';
import { allFindings, MATE } from './findings';

const HIS = new Set(['mate-threat', 'threat', 'took', 'checked', 'escaped', 'he-castled', 'he-developed', 'quiet', 'unclear']);
const piece = (kind: PieceCode): ScenePiece => ({ kind, square: 'd4', color: 'w' });

const improvement = (kind: PieceCode): Improvement => ({
  piece: piece(kind),
  to: 'e5',
  moves: 3,
  sleeping: true,
  benefits: [{ kind: 'open-file' }],
});

function improvementSpeeches(): Speech[] {
  const benefits: Benefit[] = [
    { kind: 'open-file' },
    { kind: 'leaves-home' },
    { kind: 'more-moves', before: 3, after: 13 },
    ...(['q', 'r', 'b', 'n', 'p'] as const).map(
      (kind): Benefit => ({ kind: 'protects', piece: piece(kind), alone: true }),
    ),
  ];
  return (['q', 'r', 'b', 'n'] as const).flatMap((kind) =>
    [0, 1, 3, 9].flatMap((moves) => {
      const base = { piece: piece(kind), to: 'e5', moves, sleeping: moves <= 3 };
      return benefits
        .filter((benefit) => benefit.kind !== 'open-file' || kind === 'r')
        .flatMap((benefit) => {
          const found: Improvement = { ...base, benefits: [benefit] };
          return [
            THINK_WORDS.whereTo(found),
            THINK_WORDS.right(found),
            THINK_WORDS.place(found),
            THINK_WORDS.lookAt(found),
          ];
        });
    }),
  );
}

/** كل خطة بكل قطعة، بأطول مربعاتها. */
export function allGoals(): Goal[] {
  const own = (['q', 'r', 'b', 'n'] as const).map(piece);
  return [
    ...own.flatMap((one): Goal[] => [
      { kind: 'develop', piece: one },
      ...[0, 1, 2, 4].map((moves): Goal => ({ kind: 'improve', piece: one, moves })),
      ...(['opens', 'kicks'] as const).map((gain): Goal => ({ kind: 'push', pawn: piece('p'), to: 'd5', gain, other: one })),
    ]),
    { kind: 'push', pawn: piece('p'), to: 'd5', gain: 'center', other: piece('p') },
    { kind: 'castle' },
    ...[true, false].map((open): Goal => ({ kind: 'rook-file', file: 'd', open })),
    { kind: 'weak-pawn', pawn: piece('p') },
    { kind: 'trade' },
    ...[0, 1].map((shield): Goal => ({ kind: 'king', shield })),
  ];
}

const planSpeeches = (): Speech[] =>
  [
    ...allGoals().flatMap((goal) => [
      `خطتك: ${planText(goal)}`,
      PLAN_WORDS.done(goal),
      ...(Object.keys(VOID_TEXT) as VoidReason[]).map((reason) => PLAN_WORDS.void(goal, reason)),
      ...[true, false].flatMap((safe) => [true, false].map((asks) => PLAN_WORDS.remind(goal, safe, asks))),
    ]),
    PLAN_WORDS.none(true),
    PLAN_WORDS.none(false),
  ].map((text) => ({ text }));

function alarmSpeeches(): Speech[] {
  const deep: AskedThreat = { kind: 'mate-threat', deep: true, threats: [MATE], focus: [] };
  return [
    ...Object.values(askedWords(deep)).map((say) => say()),
    ...([1, 2] as const).flatMap((mate) =>
      [true, false].flatMap((checks) => {
        const found = { mate, checks, pv: [] };
        const { mate: stop, choose, hint, shown } = ALARM_WORDS;
        return [stop(found), choose(found), hint(found), shown(found, 'Rd4#'), shown(found, 'Bd4')];
      }),
    ),
    ALARM_WORDS.stalemate(),
    ALARM_WORDS.chooseStalemate(),
  ];
}

/** كل ما يقدر أبو صالح يقوله، بكل القطع: لفحص الطول والقص على الشاشة. */
export function allSpeeches(): Speech[] {
  const findings = allFindings();
  const speeches: Speech[] = [
    ...findings.flatMap((finding) =>
      [0, 1, 2].map((variant) => ({ text: abuSalehSays(finding, variant) })),
    ),
    ...findings.filter(({ kind }) => HIS.has(kind)).map((move) => abuSalehExplains(move as HisMove)),
    ...findings
      .filter((finding) => isThreat(finding as HisMove))
      .flatMap((threat) => Object.values(askedWords(threat as AskedThreat)).map((say) => say())),
    ...improvementSpeeches(),
    ...findings
      .filter((finding) => finding.kind === 'threat')
      .flatMap((threat) => [
        THINK_WORDS.threat(threat, true),
        THINK_WORDS.threat(threat, false),
        THINK_WORDS.canTake(threat.attacker, true, true),
        THINK_WORDS.canTake(threat.attacker, false, true),
      ]),
    THINK_WORDS.wait(),
    THINK_WORDS.inCheck(),
    THINK_WORDS.wrongTarget(),
    THINK_WORDS.fairPlace(),
    THINK_WORDS.ask({ step: 1, mates: [], targets: [] }),
    THINK_WORDS.ask({ step: 1, mates: [MATE], targets: [], deep: true }),
    THINK_WORDS.mate(MATE, false),
    THINK_WORDS.mate(MATE, true),
    ...alarmSpeeches(),
    ...planSpeeches(),
    THINK_WORDS.rightMate(),
    THINK_WORDS.wrongMate(),
    ...[true, false].flatMap((safe) => [
      THINK_WORDS.ask({ step: 2, targets: [], back: false, safe }),
      THINK_WORDS.ask({ step: 2, targets: [], back: true, safe }),
      THINK_WORDS.ask({ step: 3, improvements: [], safe }),
      THINK_WORDS.ask({ step: 3, improvements: [improvement('r')], safe }),
    ]),
    THINK_WORDS.wrongPiece(),
    THINK_WORDS.wrongPlace(),
    MATE_HINT,
    BEFORE_FIRST_MOVE,
    TRAINING_WORDS.greet(true),
    TRAINING_WORDS.greet(false),
    ...Object.values(TRAINING_WORDS).filter((words) => typeof words !== 'function'),
  ];
  return [...new Map(speeches.map((speech) => [speech.text, speech])).values()];
}
