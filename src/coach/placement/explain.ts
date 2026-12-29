import { sanOf } from '../../engine/replay';
import { Scene, type ScenePiece } from '../../engine/scene';
import type { PositionLines } from '../../engine/stockfish/lines';
import { abuSalehSays } from '../abuSaleh';
import { findMistake } from '../explain';
import { describeMove } from '../moves';
import { mine, yours, by } from '../pieceText';
import { moveBenefits, winsPiece, type MoveBenefit } from '../talk/benefit';
import { say, type Say } from '../talk/game';
import { benefitPhrase, praise } from '../talk/words';
import { mateThreats, threatenedPieces } from '../threats';
import { answerBenefit, answerOf, type PlacementItem, type Skill } from './item';

/** right: الجواب. wrong: غيره. unknown: «ما أدري» */
export type Verdict = 'right' | 'wrong' | 'unknown';

export const VERDICT_TEXT: Record<Verdict, string> = {
  right: 'صح عليك',
  wrong: 'فيه أحسن منها',
  unknown: 'ما جاوبت',
};

export const SKILL_NAMES: Record<Skill, string> = {
  protect: 'حماية القطع',
  threats: 'رؤية التهديد',
  plan: 'خطة الوسط',
};

export const verdictOf = (item: PlacementItem, answer: string | null): Verdict =>
  answer === null ? 'unknown' : answer === answerOf(item) ? 'right' : 'wrong';

/** ما كان على الرقعة قبل جوابك: قطعة مهددة، أو كش مات. من الرقعة وحدها. */
function situation({ fen }: PlacementItem): Say | null {
  const position = new Scene(fen);
  const [mate] = mateThreats(position);
  if (mate) return say(`كنت أهدد بكش مات: ${describeMove(mate.san)}.`, [mate.attacker.square]);
  const [threat] = threatenedPieces(position);
  if (!threat) return null;
  const { piece, attacker } = threat;
  return say(
    `${yours(piece)} ${by(piece, 'كان مهدد', 'كانت مهددة')} من ${mine(attacker)}.`,
    [piece.square, attacker.square],
  );
}

/** الجواب ياخذ قطعة بلا مقابل أو يكسب في التبادل، وفائدة الموقف شيء ثانٍ: يُذكر الأكل أولًا. */
function winsFirst({ fen, lines }: PlacementItem, benefit: MoveBenefit): MoveBenefit | null {
  if (benefit.kind === 'takes') return null;
  return moveBenefits(new Scene(fen), answerOf({ lines }), lines[0] ?? null).find(winsPiece) ?? null;
}


/** إذا كانت الجملة الأولى قالت إن القطعة نفسها مهددة، لا نعيدها: يكفي أنها نجت. */
function praiseFor({ fen, lines }: PlacementItem, benefit: MoveBenefit, mover: ScenePiece): string {
  const position = new Scene(fen);
  const [threat] = mateThreats(position).length > 0 ? [] : threatenedPieces(position);
  if (benefit.kind === 'saves' && threat) {
    const from = benefit.moved ? answerOf({ lines }).slice(0, 2) : benefit.piece.square;
    if (from === threat.piece.square) return by(threat.piece, 'ونقلتك أنقذته.', 'ونقلتك أنقذتها.');
  }
  return praise(benefit, mover, 0);
}

/** «أخذت وزيري على h4 بلا مقابل، ووقفت كش المات.» */
function praiseBoth(wins: MoveBenefit, benefit: MoveBenefit, mover: ScenePiece): string {
  const well =
    benefit.kind === 'saves'
      ? `أنقذت ${yours(benefit.piece)} من التهديد.`
      : praise(benefit, mover, 0);
  return `${praise(wins, mover, 0).replace(/\.$/, '')}، و${well}`;
}

/** سبب ضعف جوابك إذا ثبت. after: تحليل الموقف بعده. */
function whyWrong({ fen, lines }: PlacementItem, answer: string, after: PositionLines): Say | null {
  const found = findMistake({ fenBefore: fen, uci: answer, before: lines, after });
  // «فاتك» تكرر ما تقوله جملة الأفضل بعدها
  if (!found || found.kind === 'reply' || found.kind.startsWith('missed-')) return null;
  return say(abuSalehSays(found, 0), found.focus);
}

/** كلام المدرب عن موقف بعد نهاية الاختبار: ما كان على الرقعة، ثم جوابك، ثم الأفضل وفائدته. */
export function explainItem(
  item: PlacementItem,
  answer: string | null,
  /** تحليل الموقف بعد جوابك. null إذا لا يوجد أو تعطل المحرك */
  after: PositionLines | null,
): Say[] {
  const best = answerOf(item);
  const mover = new Scene(item.fen).after(best)?.at(best.slice(2, 4));
  const benefit = answerBenefit(item.skill, item.fen, item.lines);
  if (!mover || !benefit) throw new Error(`موقف بلا شرح: ${item.id}`);
  const before = situation(item);
  const wins = winsFirst(item, benefit);
  if (answer === best) {
    const well = wins ? praiseBoth(wins, benefit, mover) : praiseFor(item, benefit, mover);
    return [...(before ? [before] : []), say(well, [mover.square])];
  }
  const wrong = answer !== null && after ? whyWrong(item, answer, after) : null;
  const move = describeMove(sanOf(item.fen, best));
  const why = [wins, benefit].flatMap((one) => (one ? [benefitPhrase(one, mover)] : [])).join('، و');
  return [
    ...(before ? [before] : []),
    ...(wrong ? [wrong] : []),
    say(`الأفضل كان ${move}: ${why}.`),
  ];
}
