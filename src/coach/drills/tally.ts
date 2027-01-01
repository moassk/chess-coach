import type { ReasonKind } from '../explain';
import { countText, gameCountText, timesText } from '../countText';
import type { MistakesOfGame } from './collect';

/** «أكثر أخطائك» من آخر كم مباراة محللة. والاتجاه نصفها مقابل النصف الذي قبله. */
export const TALLY_GAMES = 20;
const HALF = TALLY_GAMES / 2;
export const LEAST_GAMES = 3;
const TOP = 3;

/** اسم قصير لكل سبب، بصيغة الماضي: «تركت التهديد: 7 مرات في 5 مباريات». */
export const KIND_NAMES: Record<ReasonKind, string> = {
  stalemated: 'ضيّعت الفوز بالجمود',
  'allowed-mate': 'سمحت بكش مات',
  'ignored-mate': 'تركت تهديد كش مات',
  'missed-mate': 'فاتك كش مات',
  'hung-piece': 'تركت قطعة بلا حماية',
  'losing-trade': 'دخلت تبادل خاسر',
  'ignored-threat': 'تركت التهديد',
  'allowed-fork': 'سمحت بشوكة',
  discovered: 'وقعت في هجوم مكشوف',
  pinned: 'خسرت قطعة مربوطة',
  overloaded: 'حمّلت قطعة حماية شيئين',
  'check-wins': 'سمحت بكش يكسب قطعة',
  trapped: 'انحبست لك قطعة',
  'missed-capture': 'فاتك أكل مجاني',
  'missed-fork': 'فاتتك شوكة',
  'missed-attack': 'فاتك هجوم على قطعة',
  'missed-gain': 'فاتك مكسب',
  'lost-pawn': 'خسرت بيدق',
  'missed-pawn': 'فاتك بيدق',
};
export const isKind = (text: string | null): text is ReasonKind => text !== null && Object.hasOwn(KIND_NAMES, text);

export interface TallyRow {
  kind: ReasonKind;
  times: number;
  games: number;
  /** آخر 10 مباريات، والعشر قبلها. null: أقل من 20 مباراة محللة */
  trend: { now: number; before: number } | null;
}

export interface Tally {
  /** كم مباراة دخلت الحساب */
  games: number;
  /** null: أقل من 3 مباريات */
  rows: readonly TallyRow[] | null;
  /** أخطاء بلا سبب مثبت. لا تُوزّع على الأسباب */
  unproven: number;
}

/** من غلطات المباريات المحللة، الأقدم أولًا. يُحسب وقت العرض، ولا يُحفظ. */
export function tallyMistakes(all: readonly MistakesOfGame[]): Tally {
  const recent = all.slice(-TALLY_GAMES);
  if (recent.length < LEAST_GAMES) return { games: recent.length, rows: null, unproven: 0 };
  const kinds = new Map<ReasonKind, { times: number; games: number }>();
  let unproven = 0;
  for (const { mistakes } of recent) {
    const here = new Set<ReasonKind>();
    for (const { kind } of mistakes) {
      if (kind === null) {
        unproven += 1;
        continue;
      }
      const { times, games } = kinds.get(kind) ?? { times: 0, games: 0 };
      kinds.set(kind, { times: times + 1, games: here.has(kind) ? games : games + 1 });
      here.add(kind);
    }
  }
  const countIn = (games: readonly MistakesOfGame[], kind: ReasonKind) =>
    games.flatMap(({ mistakes }) => mistakes).filter((one) => one.kind === kind).length;
  const order = Object.keys(KIND_NAMES);
  const rows = [...kinds]
    .sort(([a, one], [b, two]) => two.times - one.times || two.games - one.games || order.indexOf(a) - order.indexOf(b))
    .slice(0, TOP)
    .map(
      ([kind, { times, games }]): TallyRow => ({
        kind,
        times,
        games,
        trend:
          recent.length < TALLY_GAMES
            ? null
            : { now: countIn(recent.slice(HALF), kind), before: countIn(recent.slice(0, HALF), kind) },
      }),
    );
  return { games: recent.length, rows, unproven };
}

/** «7 مرات في 5 مباريات». */
export const timesInGames = ({ times, games }: TallyRow): string => `${timesText(times)} في ${gameCountText(games)}`;

/** «أقل: آخر 10 مباريات 2، وقبلها 5». الرقم يكفي: لا نقول تحسّنت ولا ساءت من فرق صغير. */
export function trendText({ now, before }: NonNullable<TallyRow['trend']>): string {
  const mark = now < before ? 'أقل' : now > before ? 'أكثر' : 'مثل قبل';
  return `${mark}: آخر 10 مباريات ${now}، وقبلها ${before}`;
}

/** «و4 أخطاء بلا سبب مثبت». null: لا شيء. */
export function unprovenText(count: number): string | null {
  if (count === 0) return null;
  return `ومعها ${countText(count, { one: 'خطأ واحد', two: 'خطأين', few: 'أخطاء', many: 'خطأ' })} ما ثبت لها سبب واحد.`;
}

export const TOO_FEW = 'العب كم مباراة وأقول لك.';
