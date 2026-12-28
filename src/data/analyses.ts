import type { GameAnalyzer } from '../engine/analyzer';
import {
  ANALYSIS_ENGINE,
  type PositionLines,
  type SearchLimit,
} from '../engine/stockfish/lines';
import type { AnalysisDatabase } from './database';
import type { AnalysisRecord, GameRecord } from './records';

/** تحليل مباراة منتهية، كما تعرضه شاشتا النهاية والتحليل. */
export type AnalysisState =
  | { status: 'loading' }
  | { status: 'running' | 'failed'; done: number; total: number }
  | { status: 'ready'; lines: readonly PositionLines[] };

type Finished = Pick<GameRecord, 'id' | 'moves'>;

const LOADING: AnalysisState = { status: 'loading' };

const belongsTo = (record: AnalysisRecord | null, { moves }: Finished): record is AnalysisRecord =>
  record?.engine === ANALYSIS_ENGINE && record.lines.length === moves.length + 1;

/**
 * تحليلات المباريات المنتهية: من المحفوظ إن وُجد، وإلا من المحرك ثم تُحفظ.
 * أثناء اللعب يتابع المحرك المباراة هنا بصمت، ولا يخرج شيء قبل finish.
 */
export class Analyses {
  readonly #database: AnalysisDatabase;
  readonly #analyzer: GameAnalyzer;
  readonly #isSaved: (id: string) => boolean;
  readonly #finished = new Map<string, Finished>();
  readonly #states = new Map<string, AnalysisState>();
  readonly #listeners = new Set<() => void>();

  /** isSaved: هل المباراة ما زالت محفوظة؟ «امسح التقدم» قد يسبق نهاية التحليل */
  constructor(
    database: AnalysisDatabase,
    analyzer: GameAnalyzer,
    isSaved: (id: string) => boolean,
  ) {
    this.#database = database;
    this.#analyzer = analyzer;
    this.#isSaved = isSaved;
    analyzer.subscribe(() => this.#update());
  }

  /** الخصم يفكر: لا تحليل إلى أن تُستدعى الدالة الراجعة. */
  readonly hold = (): (() => void) => this.#analyzer.hold();

  /** مباراة جارية: تحليل صامت. */
  follow(id: string, moves: readonly string[]): void {
    this.#analyzer.follow(id, moves);
  }

  /** لمدرب التدريب فقط: موقف من المباراة الجارية. null إذا تغيّرت أو تعطل المحرك. */
  position(ply: number): Promise<PositionLines | null> {
    return this.#analyzer.position(ply);
  }

  /** لمدرب التدريب فقط: موقف خارج المباراة. */
  probe(fen: string, limit?: SearchLimit): Promise<PositionLines | null> {
    return this.#analyzer.probe(fen, limit);
  }

  /** انتهت الآن: ما بقي منها يكمل، ثم يُحفظ. */
  finish(game: Finished): void {
    this.#finished.set(game.id, game);
    this.#analyzer.follow(game.id, game.moves);
    this.#analyzer.releaseHolds();
  }

  /** ترك المباراة. المنتهية تكمل تحليلها. */
  leave(id: string): void {
    if (!this.#finished.has(id)) this.#analyzer.leave();
  }

  /** شاشة تعرض مباراة منتهية: تقرأ المحفوظ، وإذا لا يوجد تحلله. */
  async open(game: Finished): Promise<void> {
    if (this.state(game.id).status === 'ready') return;
    if (!this.#finished.has(game.id)) {
      // قراءة فاشلة ليست مشكلة: التحليل يُعاد
      const saved = await this.#database.readAnalysis(game.id).catch(() => null);
      if (belongsTo(saved, game)) {
        this.#set(game.id, { status: 'ready', lines: saved.lines });
        return;
      }
    }
    this.finish(game);
  }

  /** «حاول مرة ثانية» بعد الفشل. */
  retry(game: Finished): void {
    this.finish(game);
    this.#analyzer.retry();
  }

  state(id: string): AnalysisState {
    return this.#states.get(id) ?? LOADING;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  #update(): void {
    for (const { id } of this.#finished.values()) {
      const current = this.state(id);
      if (current.status === 'ready') continue;
      const lines = this.#analyzer.result(id);
      if (lines) {
        this.#set(id, { status: 'ready', lines });
        // إذا لم يُحفظ يُحلل من جديد في المرة القادمة
        if (this.#isSaved(id)) {
          const record = { id, engine: ANALYSIS_ENGINE, lines };
          this.#database.writeAnalysis(record).catch(() => undefined);
        }
        continue;
      }
      const progress = this.#analyzer.progress(id);
      if (!progress) continue;
      const { done, total, failed } = progress;
      this.#set(id, { status: failed ? 'failed' : 'running', done, total });
    }
  }

  #set(id: string, state: AnalysisState): void {
    const current = this.#states.get(id);
    if (JSON.stringify(current) === JSON.stringify(state)) return;
    this.#states.set(id, state);
    for (const listener of this.#listeners) listener();
  }
}
