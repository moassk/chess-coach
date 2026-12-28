import { gameAccuracy, phaseAccuracy } from './accuracy';
import { performanceOf } from './performance';
import { LABEL_ORDER, type AnalyzedMove, type LabeledMove, type MoveLabel, type Side } from './moves';

export const PHASES = {
  opening: { name: 'الافتتاح', from: 1, to: 9 },
  middle: { name: 'الوسط', from: 10, to: 25 },
  end: { name: 'النهاية', from: 26, to: Infinity },
} as const;

export type Phase = keyof typeof PHASES;

export const PHASE_ORDER = Object.keys(PHASES) as Phase[];

export interface SideSummary {
  accuracy: number | null;
  /** «مستوى الأداء» من هذه المباراة. null إذا لا تكفي نقلاتها أو قوة الخصم غير معروفة */
  performance: number | null;
  /** null إذا انتهت المباراة قبل المرحلة، أو بقي فيها أقل من 3 نقلات والمباراة لم تُحسم */
  phases: Record<Phase, number | null>;
  counts: Record<MoveLabel, number>;
}

export function countLabels(moves: readonly LabeledMove[]): Record<MoveLabel, number> {
  const entries = LABEL_ORDER.map((label) => [
    label,
    moves.filter((move) => move.label === label).length,
  ]);
  return Object.fromEntries(entries) as Record<MoveLabel, number>;
}

/** المصدر الوحيد لأرقام نهاية المباراة والتحليل. strength قوة الخصم المختارة في المباراة. */
export function summarizeSide(
  game: readonly AnalyzedMove[],
  side: Side,
  strength: number | null = null,
): SideSummary {
  // نقلات اللونين معًا، لأن تقلب المباراة يُحسب منها كلها
  const whole = (accuracy: number | null) => accuracy && Math.round(accuracy);
  const phase = ({ from, to }: (typeof PHASES)[Phase]) =>
    whole(
      phaseAccuracy(
        game.filter(({ n }) => n >= from && n <= to),
        side,
      ),
    );
  const accuracy = whole(gameAccuracy(game, side));
  return {
    accuracy,
    performance: strength === null ? null : performanceOf(game, side, accuracy, strength),
    phases: {
      opening: phase(PHASES.opening),
      middle: phase(PHASES.middle),
      end: phase(PHASES.end),
    },
    counts: countLabels(game.filter((move) => move.side === side)),
  };
}

/** أضعف مرحلة: هي اللي تتلوّن في الجدول. */
export function weakestPhase(summary: SideSummary): Phase | null {
  let weakest: Phase | null = null;
  let lowest = Infinity;
  for (const phase of PHASE_ORDER) {
    const accuracy = summary.phases[phase];
    if (accuracy !== null && accuracy < lowest) {
      lowest = accuracy;
      weakest = phase;
    }
  }
  return weakest;
}
