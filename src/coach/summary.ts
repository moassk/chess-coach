import { LABEL_ORDER, type AnalyzedMove, type MoveLabel, type Side } from './moves';

export const PHASES = {
  opening: { name: 'الافتتاح', from: 1, to: 9 },
  middle: { name: 'الوسط', from: 10, to: 25 },
  end: { name: 'النهاية', from: 26, to: Infinity },
} as const;

export type Phase = keyof typeof PHASES;

export const PHASE_ORDER = Object.keys(PHASES) as Phase[];

export interface SideSummary {
  accuracy: number | null;
  /** null إذا انتهت المباراة قبل المرحلة */
  phases: Record<Phase, number | null>;
  counts: Record<MoveLabel, number>;
}

/** دقة نقلة واحدة من 0 إلى 100، بمعادلة Lichess. */
export function moveAccuracy(loss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.min(100, Math.max(0, raw));
}

function averageAccuracy(moves: AnalyzedMove[]): number | null {
  if (moves.length === 0) return null;
  const total = moves.reduce((sum, move) => sum + moveAccuracy(move.loss), 0);
  return Math.round(total / moves.length);
}

function countLabels(moves: AnalyzedMove[]): Record<MoveLabel, number> {
  const entries = LABEL_ORDER.map((label) => [
    label,
    moves.filter((move) => move.label === label).length,
  ]);
  return Object.fromEntries(entries) as Record<MoveLabel, number>;
}

/** المصدر الوحيد لأرقام نهاية المباراة والتحليل. */
export function summarizeSide(game: AnalyzedMove[], side: Side): SideSummary {
  const moves = game.filter((move) => move.side === side);
  const phaseAccuracy = (phase: Phase) =>
    averageAccuracy(
      moves.filter((move) => move.n >= PHASES[phase].from && move.n <= PHASES[phase].to),
    );
  return {
    accuracy: averageAccuracy(moves),
    phases: {
      opening: phaseAccuracy('opening'),
      middle: phaseAccuracy('middle'),
      end: phaseAccuracy('end'),
    },
    counts: countLabels(moves),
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
