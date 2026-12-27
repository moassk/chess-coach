import type { Color, EndReason, Outcome } from '../engine/game';

const DRAWS: Partial<Record<EndReason, string>> = {
  stalemate: 'تعادل بالجمود',
  repetition: 'تعادل بتكرار الموقف',
  'fifty-moves': 'تعادل بقاعدة 50 نقلة',
  'insufficient-material': 'تعادل بنقص القطع',
};

/** النتيجة وسببها في جملة: «فزت بكش مات». */
export function outcomeText({ winner, reason }: Outcome, player: Color): string {
  if (winner === null) return DRAWS[reason] ?? 'تعادل';
  const won = winner === player;
  if (reason === 'resignation') return won ? 'فزت، وخصمك استسلم' : 'خسرت بالاستسلام';
  return won ? 'فزت بكش مات' : 'خسرت بكش مات';
}

/** «39 نقلة». النقلة هي دور الأبيض ودور الأسود معًا. */
export function moveCountText(halfMoves: number): string {
  const count = Math.ceil(halfMoves / 2);
  if (count === 0) return 'بدون نقلات';
  if (count === 1) return 'نقلة وحدة';
  if (count === 2) return 'نقلتين';
  return count <= 10 ? `${count} نقلات` : `${count} نقلة`;
}
