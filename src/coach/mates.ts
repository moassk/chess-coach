import { sanOf } from '../engine/replay';
import { Scene, valueOf } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { provenMate } from './explain';
import type { MateThreat } from './findings';
import type { Mate } from './threats';

/** مهما رد صاحب الدور، بعد رده كش مات في نقلة. يثبت من الرقعة وحدها: كل الردود مجرّبة. */
function isMatedNext(scene: Scene): boolean {
  const replies = scene.replies();
  return replies.length > 0 && replies.every((uci) => scene.after(uci)?.matesInOne ?? false);
}

/** كش مات مضمون في هذا العدد من نقلاتك، مهما رد. */
export interface ShortMate {
  mate: 1 | 2;
  /** خط المحرك إلى المات */
  pv: readonly string[];
  /** النقلة الأولى كش */
  checks: boolean;
}

/** عند صاحب الدور كش مات في نقلة أو نقلتين. المحرك يجده، والرقعة تثبته كاملًا. */
export function shortMate(position: Scene, [best]: PositionLines): ShortMate | null {
  const mate = provenMate(position, best);
  const next = best?.pv[0] ? position.after(best.pv[0]) : null;
  if (!best || !next || (mate !== 1 && mate !== 2)) return null;
  if (mate === 2 && !isMatedNext(next)) return null;
  return { mate, pv: best.pv, checks: next.isCheck };
}

/** النقلة ما زالت كش مات مضمونًا بهذا العدد نفسه أو أقل. */
export function keepsMate(position: Scene, uci: string, mate: 1 | 2): boolean {
  const next = position.after(uci);
  if (!next) return false;
  return next.isCheckmate || (mate === 2 && isMatedNext(next));
}

/** كل نقلة أولى تعطي كش مات في نقلتين. الأغلى أولًا، والتي في خط المحرك قبلها. */
function startsOf(idle: Scene, first: string): Mate[] {
  return idle
    .replies()
    .flatMap((uci) => {
      const next = idle.after(uci);
      const attacker = idle.at(uci.slice(0, 2));
      // الترقية بأكثر من قطعة تُحسب واحدة
      if (!next || !attacker || (uci.length > 4 && !uci.endsWith('q')) || !isMatedNext(next)) return [];
      return [{ attacker, to: uci.slice(2, 4), uci, san: sanOf(idle.fen, uci) }];
    })
    .sort((a, b) => Number(b.uci === first) - Number(a.uci === first) || valueOf(b.attacker) - valueOf(a.attacker));
}

/**
 * يهدد بكش مات في نقلتين: لو مرّرت دورك يعطيه مهما رددت. ifPass تحليل الموقف «لو مرّرت»، والرقعة تثبت خطه.
 * null إذا كان المات قادمًا مهما لعبت، فلا شيء يوقفه، أو كان عندك أنت كش مات: هجومك أسرع.
 */
export function deepMateThreat(
  position: Scene,
  [best]: PositionLines,
  ifPass: PositionLines | null,
): MateThreat | null {
  const idle = position.pass();
  if (!idle || !best || 'mate' in best.score || idle.matesInOne) return null;
  const found = ifPass && shortMate(idle, ifPass);
  if (found?.mate !== 2) return null;
  const threats = startsOf(idle, found.pv[0] as string);
  const [first] = threats;
  return first ? { kind: 'mate-threat', deep: true, threats, focus: [first.attacker.square, first.to] } : null;
}
