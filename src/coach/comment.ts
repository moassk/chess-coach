import { Scene } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { LIMITS } from './classify';
import { provenMate } from './explain';
import type { MoveLines } from './facts';
import type { CoachFinding, HisMove, MistakeReason, YourMove } from './findings';
import { readHisMove, type HisMoveInput } from './hisMove';
import { winChance } from './winChance';
import { hasOpportunity, readYourMove, stillTrue } from './yourMove';

/** «هادي» يتكلم في المهم فقط، و«يسولف» مع كل نقلة. التوقفات نفسها في الاثنين. */
export type Chattiness = 'calm' | 'chatty';

/** ما يقوله «هادي»: تهديد، كش، تبييت، أكل مجاني، وسبب الخطأ. */
const CALM: ReadonlySet<CoachFinding['kind']> = new Set([
  'mate-in-one',
  'threat',
  'checked',
  'castled',
  'took-free',
  'allowed-mate',
  'hung-piece',
  'losing-trade',
  'missed-mate',
  'missed-capture',
  'missed-fork',
  'missed-attack',
  'missed-gain',
  'still-there',
]);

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

const isMissed = ({ kind }: CoachFinding) => kind.startsWith('missed-');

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

/** نقلتك بعد رده: ما زال صحيحًا فقط. والفرصة التي ما زالت موجودة تلميح، حتى لا نكشف الجواب. */
function yourSide(round: Round, now: Scene): MistakeReason | YourMove | null {
  const finding = round.yours && readYourMove(round.yours);
  if (!finding || !stillTrue(finding, now) || !isConfirmed(finding, round)) return null;
  if (!isMissed(finding)) return finding;
  return hasOpportunity(now, round.now) ? { kind: 'still-there', focus: [] } : finding;
}

/** نقلته وحدها، لزر «ليش؟». */
export const whyHePlayed = ({ yours, his, now, ifPass }: Round): HisMove =>
  readHisMove({ ...his, yours, now, ifPass });

/**
 * تعليق واحد للدور كله، بعد رد الخصم: قبله يختفي بعد نص ثانية. نقلته المهمة (تهديد، أكل، كش) تسبق الكلام عن نقلتك، وبقية نقلاته بعدها.
 * null: ما عنده شيء مثبت، أو «هادي» والموضوع غير مهم.
 */
export function commentOnRound(round: Round, style: Chattiness): CoachFinding | null {
  const position = new Scene(round.his.fenBefore).after(round.his.uci);
  if (!position) return null;
  const his = whyHePlayed(round);
  const yours = yourSide(round, position);
  const mate = round.now[0] && provenMate(position, round.now[0]) === 1;
  const hisIsUrgent = his.kind === 'threat' || his.kind === 'took' || his.kind === 'checked';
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
        (style === 'chatty' || CALM.has((finding as CoachFinding).kind)),
    ) ?? null
  );
}

