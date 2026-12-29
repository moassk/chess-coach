import { Scene, valueOf } from '../../engine/scene';
import type { PositionLines } from '../../engine/stockfish/lines';
import { PIECE } from '../facts';
import { moveBenefits, type MoveBenefit } from '../talk/benefit';
import { mateThreats, threatenedPieces } from '../threats';
import { winChance } from '../winChance';

/** المهارات الثلاث في DESIGN.md، بترتيب عرضها. */
export const SKILLS = ['protect', 'threats', 'plan'] as const;
export type Skill = (typeof SKILLS)[number];

/** موقف في الاختبار. الجواب نقلة واحدة: lines[0].pv[0]. */
export interface PlacementItem {
  id: string;
  skill: Skill;
  fen: string;
  /** آخر نقلة للخصم، تتلوّن على الرقعة */
  last: string;
  /** أفضل نقلتين بمحرك التطبيق، ومنهما شرح المدرب */
  lines: PositionLines;
  /** نسبة من يلعب الجواب عند كل قوة من LEVELS، من Maia */
  solves: readonly number[];
}

/** أقل فرق بين الجواب وثاني أفضل نقلة، بالنقاط المئوية من فرصة الفوز. */
export const CLEAR_GAP = 10;
/** المباراة ما زالت مفتوحة: فرصتك مع الجواب، وبدونه. */
const OPEN = { best: 25, second: 85 } as const;
/** وسط المباراة، كما في هدف المهارة */
const MIDDLE = { from: 10, to: 25 } as const;

const PLAN_BENEFITS = new Set<MoveBenefit['kind']>([
  'castles',
  'develops',
  'open-file',
  'protects',
  'more-moves',
  'threatens',
]);

export const answerOf = ({ lines }: Pick<PlacementItem, 'lines'>): string => lines[0]?.pv[0] ?? '';

/** فرق الجواب عن ثاني أفضل نقلة. صفر إذا لا يوجد غيرها: نقلة إجبارية ليست سؤالًا. */
export function answerGap([best, second]: PositionLines): number {
  return best && second ? winChance(best.score) - winChance(second.score) : 0;
}

/** أي مهارة يسأل عنها الموقف قبل أن نعرف جوابه. من الرقعة وحدها. null: لا يصلح. */
export function skillAsked(position: Scene, moveNumber: number): Skill | null {
  if (position.isCheck) return null;
  if (mateThreats(position).length > 0) return 'threats';
  if (threatenedPieces(position).length > 0) return 'protect';
  return moveNumber >= MIDDLE.from && moveNumber <= MIDDLE.to ? 'plan' : null;
}

/**
 * الفائدة التي يشرحها المدرب، من جهة المهارة التي يسأل عنها الموقف. null: الجواب لا يخصها بوضوح.
 * حماية القطع: القطعة صارت آمنة، أو أكل من يهددها بلا خسارة. رؤية التهديد: توقف كش المات.
 */
export function answerBenefit(skill: Skill, fen: string, lines: PositionLines): MoveBenefit | null {
  const position = new Scene(fen);
  const benefits = moveBenefits(position, lines[0]?.pv[0] ?? '', lines[0] ?? null);
  const [top] = benefits;
  if (!top) return null;
  if (skill === 'plan') return PLAN_BENEFITS.has(top.kind) ? top : null;
  if (skill === 'threats') return benefits.find(({ kind }) => kind === 'stops-mate') ?? null;
  const saves = benefits.find((benefit) => benefit.kind === 'saves');
  if (!saves) return null;
  // أكل المهاجم نفسه، أو المهددة نفسها أكلت قطعة: أوضح من «طلعت من التهديد»، وقد تُؤكل بعدها في تبادل
  const attackers = threatenedPieces(position).map(({ attacker }) => attacker.square);
  const takes = benefits.find((benefit) => benefit.kind === 'takes');
  const isClearer =
    takes &&
    ((takes.how !== 'even' && attackers.includes(takes.target.square)) ||
      (saves.moved && valueOf(takes.target) >= PIECE));
  return isClearer ? takes : saves;
}

/**
 * موقف جوابه واحد وواضح، وينشرح بنقلة أو نقلتين: الجواب نفسه هو الذي ينقذ القطعة، أو يوقف كش المات،
 * أو يهاجم ويحسّن. جواب يحتاج حسابًا أطول لا يدخل.
 */
export function isClear(skill: Skill, fen: string, lines: PositionLines): boolean {
  const [best, second] = lines;
  if (!best || !second || answerGap(lines) < CLEAR_GAP) return false;
  if ('mate' in best.score) return false;
  if (winChance(best.score) < OPEN.best || winChance(second.score) > OPEN.second) return false;
  return answerBenefit(skill, fen, lines) !== null;
}
