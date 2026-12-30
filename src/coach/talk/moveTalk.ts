import { sanOf } from '../../engine/replay';
import { Scene, type ScenePiece } from '../../engine/scene';
import { abuSalehSays, THREAT_WORDS } from '../abuSaleh';
import { findMistake } from '../explain';
import type { Finding, MistakeReason } from '../findings';
import { closeSecond, isMistake } from '../gameReview';
import { confirmedThreats, readHisMove } from '../hisMove';
import { describeApart, describeMove, type AnalyzedMove } from '../moves';
import { noteWords } from '../noteWords';
import { mine, yours, by } from '../pieceText';
import { isThreat } from '../stops';
import { mateThreats, type Mate, type Threatened } from '../threats';
import { winChance } from '../winChance';
import { moveBenefits, type MoveBenefit } from './benefit';
import { say, type Say, type TalkGame } from './game';
import { rescueBest, rescueOf, rescuePlayed, type Rescue } from './rescue';
import {
  benefitPhrase,
  noReason,
  NO_REASON,
  ownMistake,
  praise,
  QUIET,
  rotate,
  type ReplyThreat,
} from './words';

/** النقلة رقم ply في المباراة، من صفر. */
export function moveAt({ review }: TalkGame, ply: number): AnalyzedMove {
  const move = review.moves[ply];
  if (!move) throw new Error(`لا توجد نقلة رقم ${ply}`);
  return move;
}

const percent = (chance: number) => `${Math.round(chance)}%`;

/** المربع الذي أُكل عليه في النقلة التي قبلها. */
function takenOnBefore({ review }: TalkGame, ply: number): string | null {
  const previous = review.moves[ply - 1];
  return (previous && new Scene(previous.fenBefore).captured(previous.uci)?.square) ?? null;
}

/** أهم فائدة للنقلة uci من موقف النقلة ply، وقطعتها في مكانها الجديد. */
export function topBenefit(
  game: TalkGame,
  ply: number,
  uci: string,
): { benefit: MoveBenefit; mover: ScenePiece } | null {
  const before = new Scene(moveAt(game, ply).fenBefore);
  const line = game.lines[ply]?.find(({ pv }) => pv[0] === uci) ?? null;
  const [benefit] = moveBenefits(before, uci, line, takenOnBefore(game, ply));
  const mover = before.after(uci)?.at(uci.slice(2, 4));
  return benefit && mover ? { benefit, mover } : null;
}

/** هل أنقذت uci قطعتك التي تحركت، بإثباته كله. لنقلاتك أنت فقط. */
export function rescueAt(game: TalkGame, ply: number, uci: string): Rescue | null {
  const { fenBefore, side } = moveAt(game, ply);
  if (side !== game.player) return null;
  const before = new Scene(fenBefore);
  const now = game.lines[ply] ?? [];
  const line = now.find(({ pv }) => pv[0] === uci) ?? null;
  const benefits = moveBenefits(before, uci, line, takenOnBefore(game, ply));
  return rescueOf(before, uci, line, now, game.passes[ply], benefits);
}

/** أثقل حساب في المراجعة، والسؤال والرد والشرح يطلبونه للنقلة نفسها. */
const FINDINGS = new WeakMap<TalkGame, Map<number, Finding | null>>();

/** سبب الخطأ من جهة من لعبه، أو أقوى رد عليه. */
export function findingAt(game: TalkGame, ply: number): Finding | null {
  const known = FINDINGS.get(game) ?? new Map<number, Finding | null>();
  FINDINGS.set(game, known);
  let finding = known.get(ply);
  if (finding === undefined) {
    const { fenBefore, uci } = moveAt(game, ply);
    const [before, after] = [game.lines[ply] ?? [], game.lines[ply + 1] ?? []];
    finding = findMistake({ fenBefore, uci, before, after });
    known.set(ply, finding);
  }
  return finding;
}

/** ما كان المدرب يهدده قبل نقلتك، يؤكده المحرك. */
export function threatsBefore(game: TalkGame, ply: number): Threatened[] {
  const position = new Scene(moveAt(game, ply).fenBefore);
  return confirmedThreats(position, game.lines[ply] ?? [], game.passes[ply] ?? null);
}

/** كش المات الذي كان المدرب يهدد به قبل نقلتك، من الرقعة. */
export const mateBefore = (game: TalkGame, ply: number): Mate | null =>
  mateThreats(new Scene(moveAt(game, ply).fenBefore))[0] ?? null;

/**
 * جهة «الأفضل»: «الأفضل كان الحصان إلى d5: يهدد وزيري على b6.» فارغة إذا لُعبت هي نفسها.
 * بلا فائدة مثبتة تُسمى النقلة وحدها.
 */
export function bestTalk(game: TalkGame, ply: number, variant = moveAt(game, ply).n): Say[] {
  const { bestSan, bestUci, san, uci, side } = moveAt(game, ply);
  if (uci === bestUci) return [];
  const isHis = side !== game.player;
  // القطعة كانت ستضيع: هذا هو الدرس، قبل ما تكسبه النقلة
  const rescue = rescueAt(game, ply, bestUci);
  if (rescue) return [say(rescueBest(rescue, describeApart(bestSan, bestUci, san)))];
  const top = topBenefit(game, ply, bestUci);
  const reason = top ? `: ${benefitPhrase(top.benefit, top.mover, isHis)}` : '';
  const best = `${describeApart(bestSan, bestUci, san)}${reason}`;
  const options = isHis
    ? [`الأفضل عندي كان ${best}.`, `كان لازم ألعب ${best}.`]
    : [`الأفضل كان ${best}.`, `أقوى منها ${best}.`];
  return [say(rotate(options, variant))];
}

/** ثاني أفضل نقلة، إذا كان فرقها عن الأفضل أقل من 5%، وليست هي ما لُعب. */
export function secondBest(game: TalkGame, ply: number): { san: string; uci: string } | null {
  const { fenBefore, uci } = moveAt(game, ply);
  const second = closeSecond(fenBefore, game.lines[ply] ?? []);
  return second === null || second === uci ? null : { san: sanOf(fenBefore, second), uci: second };
}

/** ما يهدده أقوى رد على نقلتك، مثبتة على الرقعة بعد الرد. */
export function threatOfReply(game: TalkGame, ply: number): ReplyThreat | null {
  const [line] = game.lines[ply + 1] ?? [];
  const uci = line?.pv[0];
  if (!line || !uci) return null;
  const position = new Scene(moveAt(game, ply).fenAfter);
  const mover = position.after(uci)?.at(uci.slice(2, 4));
  const benefits = moveBenefits(position, uci, line);
  const mate = benefits.some(({ kind }) => kind === 'threatens-mate');
  const threat = benefits.find((benefit) => benefit.kind === 'threatens');
  const target = mate ? 'mate' : threat?.kind === 'threatens' ? threat.target : null;
  return mover && target ? { mover, target } : null;
}

/** ضعيفة، خطأ، خطأ كبير، فرصة ضائعة: السبب، ثم ما كان يهددك. الأفضل في جهته، والفرصة رقم على الشاشة. */
function yourMistake(game: TalkGame, ply: number, variant: number): Say[] {
  const finding = findingAt(game, ply);
  const sayings: Say[] = [];
  if (finding?.kind === 'reply' && finding.note) {
    sayings.push(say(noteWords(finding.note), finding.focus));
  } else if (finding?.kind === 'reply') {
    const threat = threatOfReply(game, ply);
    const target = threat && threat.target !== 'mate' ? [threat.target.square] : [];
    const focus = [...finding.focus, ...target];
    sayings.push(say(noReason(finding, threat, variant), focus));
  } else if (finding) sayings.push(say(abuSalehSays(finding, variant), finding.focus));
  const mate = mateBefore(game, ply);
  const [threat] = threatsBefore(game, ply);
  if (mate && finding?.kind !== 'ignored-mate') {
    sayings.push(say(`وقبلها كنت أهدد بكش مات: ${describeMove(mate.san)}.`));
  } else if (!mate && threat && finding?.kind !== 'ignored-threat') {
    const { attacker, piece } = threat;
    const was = by(attacker, 'كان يهدد', 'كانت تهدد');
    sayings.push(say(`وقبلها ${mine(attacker)} ${was} ${yours(piece)}.`));
  }
  return sayings;
}

function yourGoodMove(game: TalkGame, ply: number, variant: number): Say[] {
  const move = moveAt(game, ply);
  const top = topBenefit(game, ply, move.uci);
  const rescue = rescueAt(game, ply, move.uci);
  const pool = move.label === 'good' ? NO_REASON.good : NO_REASON.best;
  const first = rescue ? rescuePlayed(rescue) : top ? praise(top.benefit, top.mover, variant) : rotate(pool, variant);
  if (move.label !== 'great') return [say(first)];
  const [, second] = game.lines[ply] ?? [];
  if (!second) return [say(first)];
  const others = percent(winChance(second.score));
  return [
    say(first),
    say(`لقيتها وهي صعبة: ثاني أفضل نقلة تنزّل فرصتك من ${percent(move.chanceBefore)} إلى ${others}.`),
  ];
}

/** ماذا فعل المدرب بنقلته، وإذا كانت خطأ يعترف. */
function hisMove(game: TalkGame, ply: number, variant: number): Say[] {
  const move = moveAt(game, ply);
  const previous = game.review.moves[ply - 1] ?? null;
  const now = game.lines[ply + 1] ?? [];
  const input = { fenBefore: move.fenBefore, uci: move.uci, yours: previous, now };
  const did = readHisMove({ ...input, ifPass: game.passes[ply + 1] ?? null });
  const isUrgent = isThreat(did) || did.kind === 'took' || did.kind === 'checked';
  const pool = move.label === 'good' ? NO_REASON.hisGood : NO_REASON.hisBest;
  const action = () => {
    if (new Scene(move.fenAfter).isCheckmate) return say(rotate(['كش مات.', 'وهذا كش مات.'], variant), did.focus);
    if (did.kind === 'mate-threat') {
      const move = describeMove(did.threats[0]?.san ?? '');
      const words = [`هنا أهدد بكش مات في نقلة: ${move}.`, `ملكك في خطر: ${move}، كش مات لو تركتني.`];
      return say(rotate(words, variant), did.focus);
    }
    if (did.kind === 'threat') {
      const { attacker, target } = did;
      const threatens = `${mine(attacker)} ${by(attacker, 'صار يهدد', 'صارت تهدد')} ${yours(target)}.`;
      return say(rotate([THREAT_WORDS.explain(did).text, threatens], variant), did.focus);
    }
    if (did.kind === 'unclear') return say(rotate(pool, variant));
    if (did.kind === 'quiet') return say(rotate(QUIET, variant));
    return say(abuSalehSays(did, variant), did.focus);
  };
  if (!isMistake(move)) return [action()];
  const finding = findingAt(game, ply);
  const reason = finding && finding.kind !== 'reply' ? ownMistake(finding as MistakeReason) : null;
  return [
    ...(isUrgent ? [action()] : []),
    say(
      reason ?? rotate(['غلطت هنا.', 'هذي ما كانت زينة مني.', 'كان عندي أحسن منها.'], variant),
      reason && finding ? finding.focus : [],
    ),
  ];
}

/**
 * جهة «لعبت»: سبب ما لُعب، جملة جملة، كل واحدة سطران أو أقل. لا تسمي الأفضل إلا إذا كان هو ما فاتك.
 * variant يتغيّر بين نقلة والتي بعدها، فلا تتكرر الصيغة نفسها مرتين متتاليتين.
 */
export function playedTalk(game: TalkGame, ply: number, variant = moveAt(game, ply).n): Say[] {
  const move = moveAt(game, ply);
  if (move.side !== game.player) return hisMove(game, ply, variant);
  return isMistake(move) ? yourMistake(game, ply, variant) : yourGoodMove(game, ply, variant);
}

/** كل ما يقوله عن نقلة: جهة «لعبت»، ثم جهة «الأفضل». */
export const talkAbout = (game: TalkGame, ply: number, variant = moveAt(game, ply).n): Say[] => [
  ...playedTalk(game, ply, variant),
  ...bestTalk(game, ply, variant),
];
