import type { HisMove, MateThreat, MistakeReason, Threat, YourMove } from './findings';
import { isBigLoss } from './yourMove';

/** توقف حصل في المباراة. كلها محفوظة، وعددها هو ما يُقارن بحد الإعدادات. */
export interface Stop {
  /** threat: سؤال «وش أهدد الحين؟» أو «من وين أهدد بكش مات؟». loss: نقلة تخسّرك، تشوف عقابها وترجع */
  kind: 'threat' | 'loss';
  /** رقم نقلتك وقت التوقف */
  n: number;
  /** في loss: النقلات التي رجّعها المدرب في هذا الموقف */
  returned: readonly string[];
}

/** بين سؤال تهديد والتوقف الذي قبله. */
export const THREAT_GAP = 3;
/** في الموقف الواحد يرجّع نقلتين، والثالثة تُلعب مهما كانت. */
const RETURNS = 2;

/** تهديد يُسأل عنه. */
export type AskedThreat = Threat | MateThreat;
export const isThreat = (finding: HisMove): finding is AskedThreat =>
  finding.kind === 'threat' || finding.kind === 'mate-threat';

/** سجل التوقفات بعد هذا التوقف، أو null: لا يتوقف ويكمل اللعب. */
type Decision = readonly Stop[] | null;

/**
 * بعد نقلتك وقبل رد الخصم: هل يرجّعها؟
 * نقلة ثانية تخسّرك في الموقف نفسه تُحسب توقفًا واحدًا مع الأولى. وإذا كررت نقلتك تُلعب.
 */
export function stopForLoss(
  stops: readonly Stop[],
  { n, uci, finding }: { n: number; uci: string; finding: MistakeReason | YourMove | null },
  limit: number,
): Decision {
  // الجمود له حده وكلامه: alarms.ts
  if (!finding || !isBigLoss(finding) || finding.kind === 'stalemated') return null;
  const here = stops.findIndex((stop) => stop.kind === 'loss' && stop.n === n);
  const open = stops[here];
  if (open) {
    if (open.returned.length >= RETURNS || open.returned.includes(uci)) return null;
    const returned = [...open.returned, uci];
    return stops.map((stop, i) => (i === here ? { ...open, returned } : stop));
  }
  return stops.length < limit ? [...stops, { kind: 'loss', n, returned: [uci] }] : null;
}

/**
 * بعد رد الخصم: هل يسأل عن تهديده، على قطعة أو على ملكك؟ آخر توقف محجوز لنقلة تخسّرك، فبحد 1 لا يسأل.
 * نقلة الخصم التي تأكل ليست سؤالًا، لأن الرد عليها واضح: readHisMove ترجعها took.
 */
export function stopForThreat(
  stops: readonly Stop[],
  { n, finding }: { n: number; finding: HisMove },
  limit: number,
): Decision {
  if (!isThreat(finding) || stops.length >= limit - 1) return null;
  const last = stops[stops.length - 1];
  if (last && n - last.n < THREAT_GAP) return null;
  return [...stops, { kind: 'threat', n, returned: [] }];
}

/** ضغطة اللاعب جوابًا على سؤال التهديد. بعد غلطتين يشرح المدرب ويكمل اللعب. */
export function answerThreat(
  threat: AskedThreat,
  square: string,
  wrongBefore: number,
): 'right' | 'wrong' | 'explain' {
  // المات: القطعة التي تعطيه، أو مربعه
  const answers =
    threat.kind === 'threat'
      ? threat.targets.map((target) => target.square)
      : threat.threats.flatMap(({ attacker, to }) => [attacker.square, to]);
  if (answers.includes(square)) return 'right';
  return wrongBefore === 0 ? 'wrong' : 'explain';
}
