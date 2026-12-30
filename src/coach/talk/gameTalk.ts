import type { Outcome } from '../../engine/game';
import { timesText } from '../countText';
import { castleNote, hurryNote } from '../gameNotes';
import { findLesson, isMistake } from '../gameReview';
import { moveCountText, outcomeText } from '../outcome';
import { PHASES } from '../summary';
import { say, type Say, type TalkGame } from './game';
import type { ReviewAnswer } from './question';

/** أقل تغيّر في فرصتك نسميه انقلابًا، وهو حد «خطأ». */
const TURN = 10;

const percent = (chance: number) => `${Math.round(chance)}%`;

/** فرصتك بعد كل نقلة، ومعها فرصتك في البداية. طولها عدد النقلات + 1. */
export function chancesOf({ review, player }: Pick<TalkGame, 'review' | 'player'>): number[] {
  const yours = (side: 'w' | 'b', chance: number) => (side === player ? chance : 100 - chance);
  const [first] = review.moves;
  if (!first) return [50];
  return [
    yours(first.side, first.chanceBefore),
    ...review.moves.map(({ side, chanceAfter }) => yours(side, chanceAfter)),
  ];
}

/** النقلة التي غيّرت فرصتك أكثر من غيرها، برقمها في المباراة من صفر. null إذا لا واحدة كبيرة. */
export function turningPoint(game: Pick<TalkGame, 'review' | 'player'>): number | null {
  const losses = game.review.moves.map(({ loss }) => loss);
  const biggest = Math.max(0, ...losses);
  return biggest >= TURN ? losses.indexOf(biggest) : null;
}

/** كيف مشت المباراة، وأين انقلبت. */
export function openingTalk(game: TalkGame, outcome: Outcome): Say[] {
  const { review, player } = game;
  const { accuracy } = review.summary[player];
  const other = player === 'w' ? 'b' : 'w';
  const his = review.summary[other].accuracy;
  const count = moveCountText(review.moves.length);
  const numbers = accuracy !== null && his !== null ? ` دقتك ${accuracy}%، ودقتي ${his}%.` : '';
  const sayings = [say(`${outcomeText(outcome, player)} بعد ${count}.${numbers}`)];

  const chances = chancesOf(game);
  const afterOpening = chances[PHASES.opening.to * 2];
  if (afterOpening !== undefined) {
    sayings.push(say(`طلعت من الافتتاح وفرصتك ${percent(afterOpening)}.`));
  }
  const turn = turningPoint(game);
  const move = turn === null ? undefined : review.moves[turn];
  if (turn === null || !move) {
    sayings.push(say('ما فيه نقلة وحدة قلبتها. الفرق جا شوي شوي.'));
  } else {
    const [from, to] = [percent(chances[turn] ?? 50), percent(chances[turn + 1] ?? 50)];
    const isYours = move.side === player;
    sayings.push(
      say(
        isYours
          ? `انقلبت عند نقلتك ${move.n}: فرصتك نزلت من ${from} إلى ${to}.`
          : `انقلبت عند نقلتي ${move.n}: غلطت، وارتفعت فرصتك من ${from} إلى ${to}.`,
      ),
    );
  }
  return sayings;
}

const FIRST_HABIT = 'قبل كل نقلة، شوف كل كش وكل أكل، لي ولك.';

/**
 * درس واحد، وعادة واحدة. وإذا قلت «ما شفت تهديده» مرتين أو أكثر يذكرها. ومعها ما لاحظه: الاستعجال، والتبييت.
 * times زمن كل نقلة لك، إذا كان محفوظًا.
 */
export function closingTalk(
  { review, player }: TalkGame,
  answers: readonly ReviewAnswer[],
  times?: readonly (number | null)[],
): Say[] {
  const found = findLesson(review.mine, review.window);
  const missed = answers.filter(({ intent }) => intent === 'missed-threat').length;
  const none = review.mine.some(isMistake)
    ? 'أخطاؤك هنا ما لها سبب واحد يتكرر.'
    : 'ما لقيت لك ولا غلطة. لعب نظيف.';
  const lesson = found
    ? found.lesson || 'ضاع الفوز بالجمود، وكنت متقدم.'
    : none;
  const sayings = [say(`درسك: ${lesson}`)];
  if (missed >= 2) {
    sayings.push(
      say(`قلت «ما شفت تهديده» ${timesText(missed)}. بعد كل نقلة لي، اسأل نفسك: وش تهدد؟`),
    );
  }
  const notes = [hurryNote(review.mine, times), castleNote(review.moves, player)];
  sayings.push(...notes.flatMap((note) => (note ? [say(note)] : [])));
  return [...sayings, say(`عادتك الجاية: ${found?.habit ?? FIRST_HABIT}`)];
}
