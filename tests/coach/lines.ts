import { Scene } from '../../src/engine/scene';
import type { PositionLines, Score } from '../../src/engine/stockfish/lines';

/** خطوط محرك مكتوبة: «[تقييم، «e2e4 e7e5»]»، الأفضل أولًا. */
export type Line = [score: Score, pv: string];
export const cp = (value: number): Score => ({ cp: value });
export const linesOf = (...lines: Line[]): PositionLines =>
  lines.map(([score, pv]) => ({ score, pv: pv.split(' ') }));

/** يرمي خطأ إذا فيه نقلة غير قانونية، فلا ينجح اختبار «لا يظهر» بسبب خط خربان. */
export function play(fen: string, moves: string): string {
  let scene = new Scene(fen);
  for (const uci of moves.split(' ')) {
    const next = scene.after(uci);
    if (!next) throw new Error(`نقلة غير قانونية في الاختبار: ${uci} في ${scene.fen}`);
    scene = next;
  }
  return scene.fen;
}

/** موقف «لو مرّرت دورك». */
export function passed(fen: string): string {
  const idle = new Scene(fen).pass();
  if (!idle) throw new Error(`كش، فلا تمرير: ${fen}`);
  return idle.fen;
}
