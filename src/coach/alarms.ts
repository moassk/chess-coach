import type { Scene } from '../engine/scene';
import type { PositionLines } from '../engine/stockfish/lines';
import { LIMITS } from './limits';
import { keepsMate, shortMate, type ShortMate } from './mates';
import type { TrainingAlert } from './trainer';
import { winChance } from './winChance';

/** في المباراة كلها، لكش المات الفائت وتهديده في نقلتين معًا. لا تنقص من توقفات الإعدادات، والجمود خارجها. */
export const ALARM_LIMIT = 3;

/** يوقف نقلتك قبل رده. choose: محاولة ثانية بلا كش مات، فيخيّرك. stalemate: وهي جمود، فيقولها أولًا. */
export type Alarm =
  | { kind: 'missed-mate'; found: ShortMate; choose: boolean; stalemate: boolean; alerts: readonly TrainingAlert[] }
  | { kind: 'stalemate'; alerts: readonly TrainingAlert[] };

export interface Attempt {
  /** رقم نقلتك */
  n: number;
  before: Scene;
  uci: string;
  lines: PositionLines;
}

/**
 * ثلاثة توقفات خارج توقفات الإعدادات: كش مات عندك وما لعبته، وتهديد كش مات في نقلتين، ولهما ALARM_LIMIT،
 * وجمود وأنت متقدم، بلا حد: مرة لكل موقف، وإذا كررت نقلتك تُلعب.
 * القرار لا يغيّر شيئًا إلى أن تُستدعى commit، لأنه قد يصل بعد المهلة.
 */
export class Alarms {
  #alerts: readonly TrainingAlert[];
  /** المواقف التي أوقفك فيها، والنقلات التي رجّعها جمودًا. null: رجعت لها بعد إغلاق، ولا نعرف أيها */
  readonly #missed = new Set<string>();
  readonly #stalemates = new Map<string, string | null>();

  constructor(alerts: readonly TrainingAlert[] = []) {
    this.#alerts = alerts;
  }

  get alerts(): readonly TrainingAlert[] {
    return this.#alerts;
  }

  /** مباراة محفوظة: ما توقف عنده في نقلتك الحالية محسوب من قبل. */
  resumeAt(n: number, fen: string): void {
    for (const alert of this.#alerts) {
      if (alert.n !== n) continue;
      if (alert.kind === 'missed-mate') this.#missed.add(fen);
      if (alert.kind === 'stalemate') this.#stalemates.set(fen, null);
    }
  }

  /** كش المات يسبق الجمود. null: لا يوقفك. */
  judge({ n, before, uci, lines }: Attempt): Alarm | null {
    const [best] = lines;
    if (!best) return null;
    const { fen } = before;
    const found = shortMate(before, lines);
    const isAhead = winChance(best.score) - winChance({ cp: 0 }) >= LIMITS.weak;
    const isStalemate = isAhead && before.after(uci)?.isStalemate === true;
    if (found && !keepsMate(before, uci, found.mate)) {
      const choose = this.#missed.has(fen);
      const alerts = choose ? this.#alerts : this.#with('missed-mate', n);
      if (alerts) return { kind: 'missed-mate', found, choose, stalemate: choose && isStalemate, alerts };
    }
    if (!isStalemate) return null;
    const known = this.#stalemates.get(fen);
    // كررتها بعد التنبيه: تُلعب
    if (known === null || known === uci) return null;
    const alerts: readonly TrainingAlert[] =
      known === undefined ? [...this.#alerts, { kind: 'stalemate', n }] : this.#alerts;
    return { kind: 'stalemate', alerts };
  }

  /** أوقفك فعلًا. */
  commit(alarm: Alarm, { before, uci }: Attempt): void {
    this.#alerts = alarm.alerts;
    if (alarm.kind === 'missed-mate') this.#missed.add(before.fen);
    else this.#stalemates.set(before.fen, uci);
  }

  /** سؤال تهديد كش مات في نقلتين. false: انتهى الحد. */
  askMate(n: number): boolean {
    const alerts = this.#with('mate-threat', n);
    if (alerts) this.#alerts = alerts;
    return alerts !== null;
  }

  #with(kind: 'missed-mate' | 'mate-threat', n: number): readonly TrainingAlert[] | null {
    const limited = this.#alerts.filter((alert) => alert.kind !== 'stalemate');
    return limited.length < ALARM_LIMIT ? [...this.#alerts, { kind, n }] : null;
  }
}
