import type { Side } from '../../src/coach/moves';
import { parseFen } from '../../src/engine/fen';

const KINDS: Record<string, string> = { وزير: 'q', قلعت: 'r', فيل: 'b', حصان: 'n', بيدق: 'p' };

/** «فيلك على c4» و«بيدقي على b5»: القطعة بلونها في مكانها على الرقعة. يرجع ما ليس كذلك. */
function wrongPieces(text: string, fen: string, player: Side): string[] {
  const board = new Map(parseFen(fen).map(({ name, piece }) => [name, piece]));
  const mentions = text.matchAll(/(وزير|قلعت|فيل|حصان|بيدق)(ي|ك)(?: الثانية?)? على ([a-h][1-8])/g);
  return [...mentions].flatMap(([mention, name, owner, at]) => {
    const piece = board.get(at as string);
    const isPlayers = piece?.white === (player === 'w');
    const right = piece?.kind === KINDS[name as string] && isPlayers === (owner === 'ك');
    return right ? [] : [`${mention} في ${fen}`];
  });
}

/** الجملة صحيحة إذا كانت قطعها كلها في أماكنها في واحد من هذه المواقف. وإلا يرجعها مع أولها. */
export function wrongWords(text: string, fens: readonly string[], player: Side): string | null {
  const isRight = fens.some((fen) => wrongPieces(text, fen, player).length === 0);
  return isRight ? null : `${text} | ${fens[0]}`;
}

/**
 * في المراجعة الجملتان معًا: «أخذت بيدقك على d3» قبل النقلة، و«حصاني على d3» بعدها.
 * فكل قطعة وحدها في مكانها، قبل النقلة أو بعدها.
 */
export function wrongMentions(text: string, fens: readonly string[], player: Side): string | null {
  const wrong = fens.map((fen) => new Set(wrongPieces(text, fen, player).map((one) => one.split(' في ')[0])));
  const [first, ...others] = wrong;
  const nowhere = [...(first ?? [])].filter((mention) => others.every((set) => set.has(mention)));
  return nowhere.length > 0 ? `${nowhere.join('، ')} في «${text}» | ${fens[0]}` : null;
}
