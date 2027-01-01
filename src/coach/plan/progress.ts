import { FenTrail } from '../../engine/replay';
import { Scene, valueOf } from '../../engine/scene';
import { freeFile, isWeakPawn, shieldOf, type Goal } from './goal';
import { pieceLead, pressure, whereIs } from './find';

export type VoidReason =
  | 'taken'
  | 'blocked'
  | 'no-right'
  | 'no-rook'
  | 'file-closed'
  | 'pawn-gone'
  | 'pawn-safe'
  | 'no-lead'
  | 'king-safe'
  | 'no-queen'
  /** المحرك ما عاد يؤكدها */
  | 'stale';

export type PlanState = { state: 'open' } | { state: 'done' } | { state: 'void'; reason: VoidReason };

const OPEN: PlanState = { state: 'open' };
const DONE: PlanState = { state: 'done' };
const over = (reason: VoidReason): PlanState => ({ state: 'void', reason });

/**
 * أين وصلت الخطة على الرقعة وحدها. start الموقف الذي قيلت فيه والدور لك، وmoves ما لُعب بعده، وnow الموقف الآن.
 * التحقق يسبق البطلان: رخ وصل العمود ثم تبدّل حقق خطته.
 */
export function planState(goal: Goal, start: Scene, moves: readonly string[], now: Scene): PlanState {
  const me = start.turn;
  const his = me === 'w' ? 'b' : 'w';
  const own = (kind: string) => now.pieces(me).filter((piece) => piece.kind === kind);
  switch (goal.kind) {
    case 'develop':
    case 'improve': {
      const at = whereIs(goal.piece.square, moves);
      if (at === null) return over('taken');
      return at === goal.piece.square ? OPEN : DONE;
    }
    case 'castle': {
      const king = own('k')[0]?.square ?? '';
      const from = `e${me === 'w' ? 1 : 8}`;
      const isDone = moves.some((uci, i) => i % 2 === 0 && uci.slice(0, 2) === from && /^[gc]/.test(uci.slice(2)) && start.at(from)?.kind === 'k');
      if (isDone) return DONE;
      const rights = now.fen.split(' ')[2] ?? '';
      return king === from && (me === 'w' ? /[KQ]/ : /[kq]/).test(rights) ? OPEN : over('no-right');
    }
    case 'rook-file': {
      if (own('r').some(({ square }) => square.charAt(0) === goal.file)) return DONE;
      if (own('r').length === 0) return over('no-rook');
      return freeFile(now, goal.file, me) ? OPEN : over('file-closed');
    }
    case 'weak-pawn': {
      const { square } = goal.pawn;
      const index = moves.findIndex((uci) => uci.slice(2, 4) === square);
      // أخذته أنت: نقلاتك هي الزوجية
      if (index >= 0 && index % 2 === 0) return DONE;
      const pawn = now.at(square);
      if (pawn?.kind !== 'p' || pawn.color !== his || whereIs(square, moves) !== square) return over('pawn-gone');
      if (now.attackers(square, me).length > start.attackers(square, me).length) return DONE;
      return isWeakPawn(now, pawn) ? OPEN : over('pawn-safe');
    }
    case 'push': {
      const from = goal.pawn.square;
      const played = moves.find((uci) => uci.slice(0, 2) === from || uci.slice(2, 4) === from);
      if (played === `${from}${goal.to}`) return DONE;
      if (played?.slice(2, 4) === from) return over('taken');
      if (played) return over('pawn-gone');
      return now.at(goal.to) ? over('blocked') : OPEN;
    }
    case 'trade': {
      const total = (scene: Scene) =>
        scene.pieces(his).filter(({ kind }) => kind !== 'p' && kind !== 'k').reduce((sum, piece) => sum + valueOf(piece), 0);
      if (pieceLead(now, me) < 2) return over('no-lead');
      return total(now) < total(start) ? DONE : OPEN;
    }
    case 'king': {
      if (own('q').length === 0) return over('no-queen');
      if (pressure(now, me) > pressure(start, me)) return DONE;
      return shieldOf(now, his) > goal.shield + 1 ? over('king-safe') : OPEN;
    }
  }
}

/** الخطة على مباراة كاملة: متى تحققت أو بطلت بعد أن قيلت عند ply، برقم النقلة من صفر. null: بقيت مفتوحة. */
export function followPlan(
  goal: Goal,
  moves: readonly string[],
  ply: number,
): { state: Exclude<PlanState, { state: 'open' }>; at: number } | null {
  const trail = new FenTrail();
  const start = new Scene(trail.at(moves, ply));
  for (let end = ply + 1; end <= moves.length; end += 1) {
    const found = planState(goal, start, moves.slice(ply, end), new Scene(trail.at(moves, end)));
    // نقلتك تحققها، ورده يبطلها. وسط التبادل لا يُحسب: ننتظر رده
    if (found.state === 'done' && goal.kind !== 'trade') return { state: found, at: end - 1 };
    if (found.state !== 'open' && (end - ply) % 2 === 0) return { state: found, at: end - 1 };
  }
  return null;
}
