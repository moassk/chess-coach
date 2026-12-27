import { pairMoves } from './moveList';

export interface PgnGame {
  white: string;
  black: string;
  result: string;
  moves: readonly string[];
}

/** نص المباراة بصيغة PGN، والسطر لا يتجاوز 80 حرفًا. */
export function toPgn({ white, black, result, moves }: PgnGame): string {
  const tags = [
    ['White', white],
    ['Black', black],
    ['Result', result],
  ].map(([name, value]) => `[${name} "${value}"]`);

  const tokens = pairMoves(moves).flatMap((pair) =>
    pair.black === null ? [`${pair.n}.`, pair.white] : [`${pair.n}.`, pair.white, pair.black],
  );
  const lines = [''];
  for (const token of [...tokens, result]) {
    const current = lines[lines.length - 1] as string;
    if (current === '') lines[lines.length - 1] = token;
    else if (current.length + 1 + token.length <= 80) lines[lines.length - 1] = `${current} ${token}`;
    else lines.push(token);
  }
  return `${tags.join('\n')}\n\n${lines.join('\n')}\n`;
}
