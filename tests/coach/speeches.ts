import {
  abuSalehExplains,
  abuSalehSays,
  BEFORE_FIRST_MOVE,
  MATE_HINT,
  THINK_WORDS,
  THREAT_WORDS,
  TRAINING_WORDS,
  type Speech,
} from '../../src/coach/abuSaleh';
import type { HisMove } from '../../src/coach/findings';
import type { Benefit, Improvement } from '../../src/coach/improve';
import type { PieceCode } from '../../src/engine/fen';
import type { ScenePiece } from '../../src/engine/scene';
import { allFindings } from './findings';

const HIS = new Set(['threat', 'took', 'checked', 'escaped', 'he-castled', 'he-developed', 'quiet', 'unclear']);
const piece = (kind: PieceCode): ScenePiece => ({ kind, square: 'd4', color: 'w' });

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
          const improvement: Improvement = { ...base, benefits: [benefit] };
          return [
            THINK_WORDS.whereTo(improvement),
            THINK_WORDS.right(improvement),
            THINK_WORDS.place(improvement),
            THINK_WORDS.lookAt(improvement),
          ];
        });
    }),
  );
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
      .filter((finding) => finding.kind === 'threat')
      .flatMap((threat) => Object.values(THREAT_WORDS).map((say) => say(threat))),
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
    THINK_WORDS.ask({ step: 1, targets: [] }),
    THINK_WORDS.ask({ step: 2, targets: [], back: false }),
    THINK_WORDS.ask({ step: 2, targets: [], back: true }),
    THINK_WORDS.ask({ step: 3, improvements: [] }),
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
