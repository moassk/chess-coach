import { Scene, valueOf } from '../engine/scene';
import { follow, factsOf, NAMED_WITHIN, PIECE, REAL_GAIN, type MoveLines } from './facts';
import { LIMITS } from './limits';

const isCastling = (scene: Scene, uci: string) =>
  scene.at(uci.slice(0, 2))?.kind === 'k' && Math.abs(uci.charCodeAt(0) - uci.charCodeAt(2)) === 2;

/**
 * نقلة تضحي بقطعة: بعدها خصمك يقدر ياخذ قطعة لك ويكسب 2 أو أكثر، بعد حساب ما أخذته النقلة نفسها، ولم يكن
 * يقدر قبلها. من الرقعة وحدها. البيدق ليس تضحية بقطعة.
 */
export function isSacrifice(fenBefore: string, uci: string): boolean {
  const before = new Scene(fenBefore);
  const after = before.after(uci);
  if (!after) return false;
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const taken = before.captured(uci);
  const idle = before.pass();
  return after
    .pieces(before.turn)
    .filter((piece) => piece.kind !== 'k' && valueOf(piece) >= PIECE)
    .some(({ square }) => {
      if (after.exchange(square) - (taken ? valueOf(taken) : 0) < REAL_GAIN) return false;
      const wasAt = square === to ? from : square;
      return (idle?.exchange(wasAt) ?? 0) < REAL_GAIN;
    });
}

/** التبييت، وأول 8 نقلات بلا تضحية: إيجادها متوقع، فليست «رائع». */
export function isRoutine(fenBefore: string, uci: string): boolean {
  const scene = new Scene(fenBefore);
  if (isCastling(scene, uci)) return true;
  const n = Number(fenBefore.split(' ')[5]);
  return n <= LIMITS.great.opening && !isSacrifice(fenBefore, uci);
}

/**
 * الخط يثبت أن النقلة خسّرت قطعة: 3 أو أكثر بعد أن يهدأ، والأفضل يحفظها. وتروح القطعة في أول ثلاث نقلات للخصم،
 * ومعها ما استرددته: بعدها طرقه كثيرة، فضربة بعيدة ليست إثباتًا على هذه النقلة.
 */
export function losesPiece(input: MoveLines): boolean {
  const facts = factsOf(input);
  if (!facts || !facts.reply) return false;
  const { bestGain, playedGain, before, after, reply } = facts;
  const { lost, worse } = LIMITS.gaveAway;
  if (bestGain === null || playedGain === null) return false;
  if (playedGain > -lost || bestGain - playedGain < worse) return false;
  const color = before.turn;
  const story = follow(after, reply.pv, color, before.balance(color));
  const sum = (pieces: typeof story.won, within: number) =>
    pieces
      .filter(({ square }) => (story.takenAt.get(square) ?? Infinity) <= within)
      .reduce((total, piece) => total + valueOf(piece), 0);
  const taken = before.captured(input.uci);
  const near = (taken ? valueOf(taken) : 0) + sum(story.won, NAMED_WITHIN + 1) - sum(story.lost, NAMED_WITHIN);
  return near <= -lost;
}
