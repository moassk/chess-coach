import { Scene } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { isOpen } from './accuracy';
import { LIMITS } from './classify';
import { provenMate } from './explain';
import type { MoveLines } from './facts';
import type { CoachFinding, HisMove, MistakeReason, YourMove } from './findings';
import { readHisMove, type HisMoveInput } from './hisMove';
import { isPartial } from './pawns';
import { isThreat } from './stops';
import { winChance } from './winChance';
import { hasOpportunity, readYourMove, stillTrue } from './yourMove';

/** «هادي» يتكلم في المهم فقط، و«يسولف» مع كل نقلة. التوقفات نفسها في الاثنين. */
export type Chattiness = 'calm' | 'chatty';

/** ما يقوله «هادي»: تهديد على ملكك أو قطعة، كش، تبييت، أكل مجاني، وسبب الخطأ. */
const CALM: ReadonlySet<CoachFinding['kind']> = new Set([
  'mate-in-one',
  'mate-threat',
  'threat',
  'checked',
  'castled',
  'took-free',
  'stalemated',
  'allowed-mate',
  'ignored-mate',
  'hung-piece',
  'losing-trade',
  'ignored-threat',
  'allowed-fork',
  'discovered',
  'pinned',
  'overloaded',
  'check-wins',
  'trapped',
  'missed-mate',
  'missed-capture',
  'missed-fork',
  'missed-attack',
  'missed-gain',
  'missed-pawn',
  'loose-pawn',
  'still-there',
]);

/**
 * الموقف محسوم: لا يعلّق على كل كش وأكل في النهاية، ويكتفي بما يغيّر النتيجة أو يخسّرك قطعة.
 */
const WHEN_DECIDED: ReadonlySet<CoachFinding['kind']> = new Set([
  'mate-in-one',
  'mate-threat',
  'threat',
  'stalemated',
  'allowed-mate',
  'ignored-mate',
  'hung-piece',
  'losing-trade',
  'ignored-threat',
  'allowed-fork',
  'discovered',
  'pinned',
  'overloaded',
  'check-wins',
  'trapped',
  'missed-mate',
  'still-there',
]);

/** لا تنتظر ردًا منك ولا تنبّهك: كلام الخطة يأخذ مكانها. */
const LIGHT: ReadonlySet<CoachFinding['kind']> = new Set([
  'castled',
  'developed',
  'saved',
  'better-exists',
  'escaped',
  'he-castled',
  'he-developed',
  'quiet',
  'unclear',
]);
export const isLight = (comment: CoachFinding | null): boolean => comment === null || LIGHT.has(comment.kind);

/** دور واحد: نقلتك، ثم رده. الدور لك الآن. */
export interface Round {
  /** null إذا بدأ الخصم وهذه أول نقلة */
  yours: (MoveLines & { previous: { fenBefore: string; uci: string } | null }) | null;
  his: Pick<HisMoveInput, 'fenBefore' | 'uci'>;
  now: PositionLines;
  /** لو مرّرت دورك. null إذا لم يحتجه المدرب: passPosition */
  ifPass: PositionLines | null;
  /** أنواع قالها المدرب في توقف في هذا الدور، فلا يعيدها */
  asked?: readonly CoachFinding['kind'][];
}

const isMissed = (finding: MistakeReason | YourMove): finding is MistakeReason =>
  finding.kind.startsWith('missed-');

const PRAISE: ReadonlySet<CoachFinding['kind']> = new Set([
  'saved',
  'took-free',
  'castled',
  'developed',
]);

/**
 * تحليل الموقف بعد رده يرى أبعد بنقلتين، فهو تأكيد ثانٍ: لا مدح إذا نقصت فرصتك رغم أي رد لعبه،
 * ولا «فيه أحسن منها» إذا رجعت فرصتك.
 */
function isConfirmed({ kind }: CoachFinding, { yours, now }: Round): boolean {
  const [before] = yours?.before ?? [];
  const [after] = now;
  if (!before || !after) return true;
  const drop = winChance(before.score) - winChance(after.score);
  if (PRAISE.has(kind)) return drop < LIMITS.weak;
  return kind !== 'better-exists' || drop >= LIMITS.mistake;
}

/** تقييمك الآن أقل مما كان قبل نقلتك بأكثر من بيدقين ونصف. */
function isWorseNow({ yours, now }: Round): boolean {
  const [before, after] = [yours?.before[0]?.score, now[0]?.score];
  return !!before && !!after && 'cp' in before && 'cp' in after && isPartial(before.cp - after.cp);
}

/**
 * الفرصة الفائتة بعد رده. ما زالت موجودة: تلميح فقط، حتى لا نكشف الجواب.
 * وإذا كانت النقلة نفسها ما زالت ممكنة ولا نعرف هل تنفع، لا نذكرها. وإلا راحت فنشرحها.
 */
function missedNow(finding: MistakeReason, round: Round, now: Scene): MistakeReason | YourMove {
  if (!round.yours) return finding;
  const before = new Scene(round.yours.fenBefore);
  const missed = round.yours.before[0]?.pv[0] ?? '';
  const kind = before.at(missed.slice(0, 2))?.kind;
  const to = missed.slice(2, 4);
  const best = round.now[0]?.pv[0] ?? '';
  const isBest = best.slice(2, 4) === to && now.at(best.slice(0, 2))?.kind === kind;
  if (isBest || hasOpportunity(now, round.now)) return { kind: 'still-there', focus: [] };
  // بيدق ما زال مكانه ما فات. ولا نعرف هل ينكسب الآن، فلا نذكره
  if (finding.kind === 'missed-pawn' && now.at(finding.pawn.square)?.color === finding.pawn.color) {
    return { kind: 'better-exists', focus: [] };
  }
  // القطع التي كانت الفرصة عليها ما زالت مكانها
  const targetsStay = finding.focus.every((square) => now.at(square)?.kind === before.at(square)?.kind);
  const possible = kind && targetsStay && finding.kind !== 'missed-mate' && now.canReach(kind, to);
  if (possible) return { kind: 'better-exists', focus: [] };
  // «وموقفك صار أضعف كمان» بعد رده أيضًا، وإلا فالبيدق وحده
  return finding.kind === 'missed-pawn' ? { ...finding, partial: isWorseNow(round) } : finding;
}

/** بيدق خسرته في الخط: إذا ما أخذه بعد ويقدر ياخذه الآن ينبّه عليه، وإلا «فيه أحسن منها» وحدها. */
function pawnNow(finding: MistakeReason | YourMove, now: Scene): MistakeReason | YourMove {
  if (finding.kind !== 'lost-pawn') return finding;
  const [pawn] = finding.trade ? [] : finding.pawns;
  const loose: YourMove | undefined = pawn && { kind: 'loose-pawn', pawn, focus: [pawn.square] };
  return loose && stillTrue(loose, now) ? loose : { kind: 'better-exists', focus: [] };
}

/** نقلتك بعد رده: ما زال صحيحًا فقط. */
function yourSide(round: Round, now: Scene): MistakeReason | YourMove | null {
  const played = round.yours && readYourMove(round.yours);
  if (!played) return null;
  const finding = isMissed(played) ? missedNow(played, round, now) : pawnNow(played, now);
  return stillTrue(finding, now) && isConfirmed(finding, round) ? finding : null;
}

/** نقلته وحدها، لزر «ليش؟». */
export const whyHePlayed = ({ yours, his, now, ifPass }: Round): HisMove =>
  readHisMove({ ...his, yours, now, ifPass });

/**
 * تعليق واحد للدور كله، بعد رد الخصم: قبله يختفي بعد نص ثانية.
 * نقلته المهمة (تهديد، أكل، كش) تسبق الكلام عن نقلتك، وبقية نقلاته بعدها.
 * null: ما عنده شيء مثبت، أو الموضوع غير مهم لـ«هادي» أو لموقف محسوم.
 */
export function commentOnRound(round: Round, style: Chattiness): CoachFinding | null {
  const position = new Scene(round.his.fenBefore).after(round.his.uci);
  if (!position) return null;
  const his = whyHePlayed(round);
  const yours = yourSide(round, position);
  const [best] = round.now;
  const mate = best && provenMate(position, best) === 1;
  // محسوم الآن وقبل نقلتك أيضًا. وإلا فالأكل هو الذي حسمه، وهذا مهم
  const isDecided = [best, round.yours?.before[0] ?? best].every(
    (line) => line !== undefined && !isOpen(winChance(line.score)),
  );
  const hisIsUrgent = isThreat(his) || his.kind === 'took' || his.kind === 'checked';
  const ordered: (CoachFinding | null | false | undefined)[] = [
    mate && { kind: 'mate-in-one', focus: [] },
    hisIsUrgent && his,
    yours,
    his.kind !== 'unclear' && his,
  ];
  return (
    ordered.find(
      (finding): finding is CoachFinding =>
        Boolean(finding) &&
        !round.asked?.includes((finding as CoachFinding).kind) &&
        (style === 'chatty' || CALM.has((finding as CoachFinding).kind)) &&
        (!isDecided || WHEN_DECIDED.has((finding as CoachFinding).kind)),
    ) ?? null
  );
}

