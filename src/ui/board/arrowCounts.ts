import { parseFen, squarePosition } from '../../engine/fen';

/** سهم رسمه اللاعب. اللون من صاحب القطعة وقت الرسم. */
export interface DrawnArrow {
  from: string;
  to: string;
  /** mine: قطعتي. his: قطعة خصمي. empty: مربع فاضي */
  kind: 'mine' | 'his' | 'empty';
}

/** عدد أسهم وصلت لمربع واحد، ومكانه على الرقعة. */
export interface ArrowCount {
  square: string;
  mine: number;
  his: number;
  /** مربع فاضي جنبه يُكتب فيه العدد */
  at: string;
}

const nameOf = (file: number, row: number) => `${'abcdefgh'.charAt(file)}${8 - row}`;

/** المربعات التي يمر فوقها السهم، ومنها طرفاه. */
function crossed({ from, to }: DrawnArrow): Set<string> {
  const [start, end] = [squarePosition(from), squarePosition(to)];
  const [files, rows] = [end.file - start.file, end.row - start.row];
  const steps = Math.max(Math.abs(files), Math.abs(rows)) * 4;
  const over = new Set<string>();
  for (let i = 0; i <= steps; i += 1) {
    const part = i / steps;
    over.add(nameOf(Math.round(start.file + files * part), Math.round(start.row + rows * part)));
  }
  return over;
}

/** كم سهم لي وكم له وصل لهذا المربع. الأصفر بلا صاحب، فلا يُحسب. */
export function countAt(arrows: readonly DrawnArrow[], square: string): { mine: number; his: number } {
  const here = arrows.filter(({ to }) => to === square);
  const of = (kind: DrawnArrow['kind']) => here.filter((arrow) => arrow.kind === kind).length;
  return { mine: of('mine'), his: of('his') };
}

/**
 * «1 : 2» لكل مربع وصله سهمان أو أكثر: من أسهم اللاعب وحدها، بلا محرك ولا حساب للموقف.
 * العدد يأخذ مربعًا فاضيًا، فلا يغطي قطعة ولا يخرج عن الرقعة: الأقرب، ثم الذي لا يمر فوقه سهم، ثم يمينه.
 */
export function arrowCounts(arrows: readonly DrawnArrow[], fen: string, flipped: boolean): ArrowCount[] {
  const free = parseFen(fen).filter(({ piece }) => !piece).map(({ name }) => name);
  const busy = new Set(arrows.flatMap((arrow) => [...crossed(arrow)]));
  const targets = [...new Set(arrows.map(({ to }) => to))];
  const used = new Set<string>(targets);
  return targets.flatMap((square) => {
    const { mine, his } = countAt(arrows, square);
    if (mine + his < 2) return [];
    const here = squarePosition(square);
    const cost = (name: string) => {
      const { file, row } = squarePosition(name);
      const right = (file - here.file) * (flipped ? -1 : 1);
      const distance = Math.hypot(file - here.file, row - here.row);
      return distance * 10 + (busy.has(name) ? 9 : 0) + (row === here.row ? 0 : 1) - Math.sign(right) * 0.5;
    };
    const [at] = free.filter((name) => !used.has(name)).sort((a, b) => cost(a) - cost(b));
    if (!at) return [];
    used.add(at);
    return [{ square, mine, his, at }];
  });
}
