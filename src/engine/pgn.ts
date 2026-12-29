import type { Outcome } from './game';
import { pairMoves } from './moveList';

export interface PgnGame {
  event: string;
  /** بتوقيت اللاعب */
  date: Date | null;
  white: string;
  black: string;
  /** القوة المعروضة، أو نقاط اللاعب وقتها. الغائب لا يُكتب */
  whiteElo?: number | null;
  blackElo?: number | null;
  outcome: Outcome;
  /** سبب النهاية مكتوب */
  ending: string;
  /** «Nf3» */
  sans: readonly string[];
}

const RESULTS = { w: '1-0', b: '0-1' } as const;

const pgnDate = (date: Date | null) => {
  if (!date) return '????.??.??';
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map((part) => String(part).padStart(2, '0')).join('.');
};

/** بعض قارئات PGN لا تفهم علامة التنصيص المهرّبة، فنستبدلها. */
const tagText = (value: string) => value.replace(/["\\]/g, "'");

/** نص المباراة بصيغة PGN، بالترويسة القياسية، والسطر لا يتجاوز 80 حرفًا. */
export function toPgn(game: PgnGame): string {
  const { event, date, white, black, whiteElo, blackElo, outcome, ending, sans } = game;
  const result = outcome.winner ? RESULTS[outcome.winner] : '1/2-1/2';
  const tags = [
    ['Event', event],
    ['Site', '?'],
    ['Date', pgnDate(date)],
    ['Round', '-'],
    ['White', white],
    ['Black', black],
    ['Result', result],
    ...(whiteElo ? [['WhiteElo', String(whiteElo)]] : []),
    ...(blackElo ? [['BlackElo', String(blackElo)]] : []),
    ['Termination', ending],
  ].map(([name, value]) => `[${name} "${tagText(value ?? '')}"]`);

  const tokens = pairMoves(sans).flatMap((pair) =>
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
