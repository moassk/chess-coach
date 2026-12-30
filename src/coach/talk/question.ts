import { Scene, type ScenePiece } from '../../engine/scene';
import type { PositionLines } from '../../engine/stockfish/lines';
import { abuSalehSays } from '../abuSaleh';
import { judgeMove } from '../classify';
import { findMistake } from '../explain';
import type { MistakeReason } from '../findings';
import { describeMove } from '../moves';
import { noteWords } from '../noteWords';
import { isLoss } from '../yourMove';
import { by, mine, yourName, yours } from '../pieceText';
import { mateThreats, threatenedPieces, type Threatened } from '../threats';
import { moveBenefits } from './benefit';
import { say, type Say, type TalkGame } from './game';
import { rescuePlayed } from './rescue';
import { findingAt, mateBefore, moveAt, rescueAt, threatOfReply, threatsBefore } from './moveTalk';
import { benefitPhrase, missedHint, rotate, strongestText, VOICES } from './words';

/** جوابك على «وش كان في بالك؟». skip: تخطّيت السؤال هذه الزيارة، ولا يُحفظ. */
export type Intent = 'protect' | 'attack' | 'missed-threat' | 'unsure' | 'skip';
export const INTENTS: readonly Intent[] = ['protect', 'attack', 'missed-threat', 'unsure', 'skip'];

/** نص الأزرار، بترتيبها. */
export const INTENT_TEXT: Record<Intent, string> = {
  protect: 'أحمي قطعة',
  attack: 'أهاجم',
  'missed-threat': 'ما شفت تهديده',
  unsure: 'ما أدري',
  skip: 'تخطّى',
};

/** جواب محفوظ مع المباراة. */
export interface ReviewAnswer {
  /** رقم نقلتك */
  n: number;
  intent: Intent;
}

/** الأجوبة الفعلية. «تخطّى» المحفوظ من نسخ سابقة ليس جوابًا، فيُسأل عنه من جديد. */
export const realAnswers = (answers: readonly ReviewAnswer[] | undefined): ReviewAnswer[] =>
  (answers ?? []).filter(({ intent }) => intent !== 'skip');

/** القطعة التي حمتها النقلة فعلًا: أنقذتها، أو صار لها حامٍ جديد. */
export function protectedBy(before: Scene, after: Scene, uci: string): Say | null {
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  for (const { piece: threatened, attacker } of threatenedPieces(before)) {
    const piece = after.at(threatened.square === from ? to : threatened.square);
    if (piece?.kind !== threatened.kind || after.exchange(piece.square) > 0) continue;
    const was = by(piece, 'كان مهدد', 'كانت مهددة');
    return say(`فعلًا، ${yourName(piece)} ${was} من ${mine(attacker)}، والحين ${by(piece, 'آمن', 'آمنة')}.`, [
      piece.square,
    ]);
  }
  const mover = after.at(to);
  if (!mover) return null;
  const color = before.turn;
  // قطعة كان يهاجمها الخصم، وصار حاميها الجديد هو القطعة التي تحركت. إذا انكشفت لأنها هي تحركت فلا فضل لها
  const [guarded] = after
    .pieces(color)
    .filter(({ kind, square }) => kind !== 'k' && square !== to)
    .filter(({ square }) => before.attackers(square, after.turn).length > 0)
    .filter(({ square }) => after.capturers(square).length > 0)
    .filter(({ square }) => after.attackers(square, color).some((guard) => guard.square === to))
    .filter(({ square }) => !before.attackers(square, color).some((guard) => guard.square === from));
  if (!guarded) return null;
  // حامٍ واحد قد لا يكفي: ما زال يكسب إذا بدأ الأكل
  const enough = after.exchange(guarded.square) === 0;
  const guards = `${yours(mover)} ${by(mover, 'صار يحمي', 'صارت تحمي')} ${yours(guarded)}`;
  return say(enough ? `فعلًا، ${guards}.` : `${guards}، بس هذا ما يكفي.`, [guarded.square]);
}

/** ما هاجمته النقلة فعلًا: أكل، أو كش، أو قطعة تقدر تاخذها الآن ولم تكن تقدر. المربوطة لا تُحسب. */
function attackedBy(before: Scene, after: Scene, uci: string): Say | null {
  const to = uci.slice(2, 4);
  const taken = before.captured(uci);
  if (taken) return say(`فعلًا، أخذت ${mine(taken)}.`, [to]);
  if (after.isCheck) return say('فعلًا، نقلتك كش على ملكي.', [to]);
  const [mate] = mateThreats(after);
  if (mate) return say('فعلًا، نقلتك تهدد بكش مات في نقلة.', [to]);
  const next = after.pass();
  const mover = after.at(to);
  if (!next || !mover) return null;
  const takes = (scene: Scene, target: ScenePiece) =>
    scene.capturers(target.square).some((taker) => taker.square === (scene === next ? to : uci.slice(0, 2)));
  const [target] = next
    .pieces(after.turn)
    .filter(({ kind }) => kind !== 'k')
    .filter((one) => takes(next, one) && !takes(before, one));
  if (!target) return null;
  return say(`فعلًا، ${yours(mover)} ${by(mover, 'يهاجم', 'تهاجم')} ${mine(target)}.`, [target.square]);
}

/** نفي التهديد. ليس أول الكلام أبدًا، ولا يبقى بعده شيء: راجع reply. */
const NO_THREAT = 'ما لقيت تهديد أكيد عليك قبلها.';

const IN_CHECK = 'ملكك كان في كش، وهذا أول شي ترد عليه.';

/** رد المدرب على جوابك، من الموقف وحده. لا يوافق على شيء غير صحيح. */
function reaction(game: TalkGame, ply: number, intent: Intent, variant: number): Say {
  const { fenBefore, uci } = moveAt(game, ply);
  const before = new Scene(fenBefore);
  const after = before.after(uci);
  if (!after) throw new Error(`نقلة غير قانونية: ${uci}`);
  const mate = mateBefore(game, ply);
  const [threat] = threatsBefore(game, ply);
  // على الرقعة مهددة والمحرك ما أكدها: لا ننفي ولا نقول إنها السبب
  const [attacked] = threat ? [] : threatenedPieces(before);
  const attackedSay = ({ attacker, piece }: Threatened, wanted: boolean): Say => {
    const attacks = `${mine(attacker)} ${by(attacker, 'كان يهاجم', 'كانت تهاجم')} ${yours(piece)}`;
    const missed = wanted ? `، ونقلتك ما ${by(piece, 'حمته', 'حمتها')}` : '';
    const tail = game.passes[ply]?.length ? ' بس هذا ما كان أهم شي هنا.' : '';
    return say(`${attacks}${missed}.${tail}`, [piece.square]);
  };
  switch (intent) {
    case 'protect': {
      if (mate) {
        const isStopped = !after.matesInOne;
        return isStopped
          ? say('فعلًا، حميت ملكك: كنت أهدد بكش مات، ووقفته.')
          : say('اللي احتاج حماية هو ملكك، ونقلتك ما حمته: كنت أهدد بكش مات.');
      }
      const found = protectedBy(before, after, uci);
      if (found) return found;
      if (before.isCheck) return say(IN_CHECK);
      if (attacked) return attackedSay(attacked, true);
      if (!threat) return say('أفهمك، لكن ما لقيت قطعة لك احتاجت حماية هنا.');
      const { piece } = threat;
      return say(
        `القطعة اللي احتاجت حماية هي ${yours(piece)}، ونقلتك ما ${by(piece, 'حمته', 'حمتها')}.`,
        [piece.square],
      );
    }
    case 'attack':
      return (
        attackedBy(before, after, uci) ??
        say(
          rotate(
            ['الهجوم زين، بس هالنقلة ما هاجمت ولا قطعة لي.', 'النية زينة، لكن نقلتك ما هددت شي عندي.'],
            variant,
          ),
        )
      );
    case 'missed-threat': {
      if (mate) {
        const { attacker, to, san } = mate;
        return say(`تصير. كنت أهدد بكش مات: ${describeMove(san)}.`, [attacker.square, to]);
      }
      if (before.isCheck) return say(IN_CHECK);
      if (threat) {
        const { attacker, piece } = threat;
        return say(
          `تصير. ${mine(attacker)} ${by(attacker, 'كان يهدد', 'كانت تهدد')} ${yours(piece)}.`,
          [piece.square],
        );
      }
      if (attacked) return attackedSay(attacked, false);
      const finding = findingAt(game, ply);
      if (finding && isLoss(finding)) return say(`${NO_THREAT} المشكلة طلعت بعد نقلتك.`);
      if (finding && finding.kind !== 'reply') return say(`${NO_THREAT} اللي فاتك فرصة لك.`);
      return say(NO_THREAT);
    }
    case 'unsure':
    case 'skip':
      return say(rotate(VOICES[game.coachId].unsure, variant));
  }
}

/**
 * الأهم في الخطأ، وهو أول ما يقوله بعد جوابك: السبب المثبت كما هو إذا كان خسارة، وتلميح بلا مربع إذا كان
 * فرصة. بلا سبب مثبت: أقوى رد عندي وما ياخذه.
 */
export function mainPoint(game: TalkGame, ply: number, variant: number): Say {
  const finding = findingAt(game, ply);
  if (!finding) return say('فيه أحسن منها، وما لقيت سبب واحد أكيد.');
  if (finding.kind === 'reply') {
    const threat = threatOfReply(game, ply);
    const target = finding.capture?.lost ?? (threat && threat.target !== 'mate' ? threat.target : null);
    return say(`أقوى رد عندي: ${strongestText(finding, threat)}.`, target ? [target.square] : []);
  }
  const reason = finding as MistakeReason;
  const hint = missedHint(reason);
  return hint ? say(hint) : say(abuSalehSays(reason, variant), reason.focus);
}

/** السؤال قبل أن يكشف الجواب. */
export const askAbout = (game: TalkGame, variant: number): Say =>
  say(rotate(VOICES[game.coachId].ask, variant));

/** «ورّني وش تلعب بدالها». */
export const tryPrompt = (game: TalkGame, variant: number): Say =>
  say(rotate(VOICES[game.coachId].tryIt, variant));

/** الأهم سمّى التهديد الذي ما شفته، فلا نعيده. */
const THAT_ONE = 'هذا هو التهديد اللي ما شفته.';

/** بعد جوابك: الأهم أولًا، ثم رده على جوابك، ثم «ورّني وش تلعب بدالها». */
export function reply(game: TalkGame, ply: number, intent: Intent, variant: number): Say[] {
  const finding = findingAt(game, ply);
  const main = mainPoint(game, ply, variant);
  const [threat] = intent === 'missed-threat' ? threatsBefore(game, ply) : [];
  const isSaid =
    intent === 'missed-threat' &&
    (finding?.kind === 'ignored-mate' ||
      (finding?.kind === 'ignored-threat' && finding.lost.square === threat?.piece.square));
  const answer = isSaid ? say(THAT_ONE, main.focus) : reaction(game, ply, intent, variant);
  const note =
    finding?.kind !== 'reply'
      ? []
      : [say(finding.note ? noteWords(finding.note) : 'وما لقيت سبب واحد أكيد.', finding.focus)];
  // النفي وحده لا يفيد: بعد كل المفيد، ولا شيء بعده يخفيه «المزيد»
  if (answer.text.startsWith(NO_THREAT)) return [main, ...note, answer];
  return [main, answer, ...note, tryPrompt(game, variant)];
}

export type TryVerdict = 'best' | 'close' | 'wrong';

export interface TryComment {
  verdict: TryVerdict;
  say: Say;
}

/**
 * تعليقه على محاولتك. after تحليل الموقف بعدها، أو null إذا لا يجيب المحرك: الحكم من التحليل
 * المحفوظ وحده، بلا سبب.
 */
export function commentOnTry(
  game: TalkGame,
  ply: number,
  uci: string,
  after: PositionLines | null,
  variant: number,
): TryComment {
  const voice = VOICES[game.coachId];
  const { fenBefore, uci: played, bestUci } = moveAt(game, ply);
  const before = game.lines[ply] ?? [];
  const scene = new Scene(fenBefore);
  const next = scene.after(uci);
  const line = before.find(({ pv }) => pv[0] === uci) ?? null;
  const [benefit] = moveBenefits(scene, uci, line);
  const mover = next?.at(uci.slice(2, 4));
  const rescue = rescueAt(game, ply, uci);
  const why = rescue ? ` ${rescuePlayed(rescue)}` : benefit && mover ? ` ${benefitPhrase(benefit, mover)}.` : '';
  if (uci === bestUci || next?.isCheckmate) {
    return { verdict: 'best', say: say(rotate(voice.solved, variant) + why) };
  }
  if (uci === played) return { verdict: 'wrong', say: say('هذي نفس نقلتك في المباراة. جرّب غيرها.') };
  const isClose = after
    ? judgeMove({ fenBefore, uci, before, after }).good
    : game.review.mine.some(({ fenBefore: fen, alsoGood }) => fen === fenBefore && alsoGood === uci);
  if (isClose) return { verdict: 'close', say: say(rotate(voice.close, variant) + why) };
  const finding = after && findMistake({ fenBefore, uci, before, after });
  if (finding && isLoss(finding)) {
    return { verdict: 'wrong', say: say(abuSalehSays(finding as MistakeReason, variant), finding.focus) };
  }
  const hint = finding && finding.kind !== 'reply' ? missedHint(finding as MistakeReason) : null;
  return {
    verdict: 'wrong',
    say: say(hint ?? rotate(['فيه أفضل منها. جرّب ثاني.', 'قربت، بس فيه أحسن. جرّب ثاني.'], variant)),
  };
}
