import { Scene } from '../engine/scene';

/** «افتح نافذة لملكك»: بيدق ومربع، والنقلة قانونية في مباراتك وتفتح للملك مخرجًا من المات نفسه. */
export interface KingWindow {
  from: string;
  to: string;
}

const HOME = { w: 1, b: 8 } as const;
const squareAt = (file: number, rank: number) => `${String.fromCharCode(file)}${rank}`;

/**
 * مات الصف الأخير: الملك في صفه الأول، والكش من قلعة أو وزير على الصف نفسه، وقدامه بيدق له يحبسه.
 * يرجع بيادقه التي قدام الملك، من طرف الرقعة إلى الوسط. null: مات من نوع ثانٍ.
 */
function shutIn(mated: Scene): { king: string; pawns: string[] } | null {
  if (!mated.isCheckmate) return null;
  const color = mated.turn;
  const king = mated.pieces(color).find(({ kind }) => kind === 'k')?.square ?? '';
  const [file, rank] = [king.charCodeAt(0), Number(king.charAt(1))];
  if (rank !== HOME[color]) return null;
  const checkers = mated.attackers(king, color === 'w' ? 'b' : 'w');
  const alongRank = ({ kind, square }: { kind: string; square: string }) =>
    (kind === 'r' || kind === 'q') && Number(square.charAt(1)) === rank;
  if (checkers.length === 0 || !checkers.every(alongRank)) return null;
  const front = rank + (color === 'w' ? 1 : -1);
  const pawns = [file - 1, file, file + 1]
    .map((at) => squareAt(at, front))
    .filter((square) => {
      const piece = /^[a-h]/.test(square) ? mated.at(square) : null;
      return piece?.kind === 'p' && piece.color === color;
    })
    .sort((a, b) => edge(b) - edge(a));
  return pawns.length > 0 ? { king, pawns } : null;
}
/** البعد عن وسط الرقعة. بيدق الطرف أقل ما يضعف الملك. */
const edge = (square: string) => Math.abs(square.charCodeAt(0) - 'd'.charCodeAt(0) - 0.5);

/**
 * النافذة التي كانت تمنع هذا المات: fenBefore موقفك قبل نقلتك uci، وpv ما بعدها إلى كش المات.
 * النقلة قانونية هناك، وبعدها لا كش مات في نقلة، ولو كان البيدق في مكانه الجديد وقت المات لهرب الملك.
 * null: ليس مات صف أخير، أو لا نافذة تنفع.
 */
export function kingWindow(fenBefore: string, uci: string, pv: readonly string[]): KingWindow | null {
  const before = new Scene(fenBefore);
  let mated = before.after(uci);
  for (const move of pv) mated = mated?.after(move) ?? null;
  const shut = mated && mated.turn === before.turn ? shutIn(mated) : null;
  if (!mated || !shut) return null;
  const legal = new Set(before.replies());
  const up = before.turn === 'w' ? 1 : -1;
  for (const steps of [1, 2]) {
    for (const from of shut.pawns) {
      const to = `${from.charAt(0)}${Number(from.charAt(1)) + up * steps}`;
      if (before.at(from)?.kind !== 'p' || !legal.has(`${from}${to}`)) continue;
      const opened = mated.withMoved(from, to);
      if (!opened?.replies().includes(`${shut.king}${from}`)) continue;
      if (before.after(`${from}${to}`)?.matesInOne) continue;
      return { from, to };
    }
  }
  return null;
}
