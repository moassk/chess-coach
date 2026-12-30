import { classifyGame } from '../coach/classify';
import { reviewGame } from '../coach/gameReview';
import { gameMistakes, MISTAKES_VERSION, type GameMistake } from '../coach/drills/mistakes';
import { gameSkills, type GameSkills } from '../coach/skills';
import { summarizeSide } from '../coach/summary';
import { passNeededAfter, type Passes } from '../coach/talk/game';
import type { GameAnalyzer } from '../engine/analyzer';
import { replay } from '../engine/replay';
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
type Reviewed = Pick<GameRecord, 'id' | 'moves' | 'playerColor'>;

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
  readonly #passes = new Map<string, Promise<Passes | null>>();
  #extending: Promise<void> = Promise.resolve();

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

  /**
   * تحليل «لو مرّرت دورك» لمباراة جاهزة: من المحفوظ، وإلا من المحرك ثم يُحفظ.
   * null إذا انشغل المحرك بمباراة ثانية أو تعطل. الطلب التالي يعيد المحاولة.
   */
  passes(game: Reviewed, lines: readonly PositionLines[]): Promise<Passes | null> {
    const known = this.#passes.get(game.id);
    if (known) return known;
    const reading = this.#readPasses(game, lines).then((passes) => {
      if (!passes) this.#passes.delete(game.id);
      return passes;
    });
    this.#passes.set(game.id, reading);
    return reading;
  }

  /** موقف واحد حول مباراة منتهية: محاولتك في «جرّبها بنفسك» وتجاربك. لا يُحفظ. null إذا تعطل المحرك. */
  study(
    { id, moves }: Finished,
    lines: readonly PositionLines[],
    fen: string,
    limit?: SearchLimit,
  ): Promise<PositionLines | null> {
    this.#analyzer.restore(id, moves, lines);
    return this.#analyzer.probe(fen, limit);
  }

  /** دقة اللاعب إذا كان تحليل المباراة محفوظًا. undefined: لم تُحلل بعد. */
  async accuracy(game: Reviewed): Promise<number | null | undefined> {
    const saved = await this.#database.readAnalysis(game.id).catch(() => null);
    if (!belongsTo(saved, game)) return undefined;
    if (saved.accuracy !== undefined) return saved.accuracy;
    const moves = classifyGame(game.moves, saved.lines);
    const { accuracy } = summarizeSide(moves, game.playerColor);
    await this.#extend(game.id, { accuracy });
    return accuracy;
  }

  /** ما قالته المباراة عن مهاراتك. undefined: لم تُحلل بعد. يُحسب مرة ويُحفظ مع التحليل. */
  async skills(game: Reviewed): Promise<GameSkills | undefined> {
    const saved = await this.#database.readAnalysis(game.id).catch(() => null);
    if (!belongsTo(saved, game)) return undefined;
    if (saved.skills) return saved.skills;
    const skills = gameSkills(reviewGame(game.moves, saved.lines, game.playerColor).mine);
    await this.#extend(game.id, { skills });
    return skills;
  }

  /** غلطاتك في مباراة محللة. undefined: لم تُحلل بعد. تُحسب مرة وتُحفظ مع التحليل، حتى يتغير الحكم. */
  async mistakes(game: Reviewed): Promise<readonly GameMistake[] | undefined> {
    const saved = await this.#database.readAnalysis(game.id).catch(() => null);
    if (belongsTo(saved, game) && saved.mistakes?.version === MISTAKES_VERSION) return saved.mistakes.list;
    // انتهى الآن: قد يسبق حفظه
    const lines = await this.saved(game);
    if (!lines) return undefined;
    const list = gameMistakes(game.moves, lines, game.playerColor);
    await this.#extend(game.id, { mistakes: { version: MISTAKES_VERSION, list } });
    return list;
  }

  /** تحليل محفوظ لمباراة. undefined: لم تُحلل. */
  async saved(game: Finished): Promise<readonly PositionLines[] | undefined> {
    const known = this.state(game.id);
    if (known.status === 'ready') return known.lines;
    const saved = await this.#database.readAnalysis(game.id).catch(() => null);
    return belongsTo(saved, game) ? saved.lines : undefined;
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

  /**
   * يحلل مباراة منتهية إلى آخرها. false: تعطل المحرك. isOn: ما زال مطلوبًا، ويُسأل قبل أن يلمس المحرك، لأن مباراة
   * قد تبدأ أثناء القراءة. إذا أُوقف بـ pause يرجع أيضًا.
   */
  async complete(game: Finished, isOn: () => boolean): Promise<boolean> {
    if ((await this.saved(game)) !== undefined) return true;
    if (!isOn()) return false;
    const hasFailed = this.state(game.id).status === 'failed';
    this.finish(game);
    if (hasFailed) this.#analyzer.retry();
    return new Promise((resolve) => {
      const check = () => {
        const { status } = this.state(game.id);
        const isEnded = status === 'ready' || status === 'failed';
        if (isOn() && !isEnded) return;
        this.#listeners.delete(check);
        resolve(status === 'ready');
      };
      this.#listeners.add(check);
      check();
    });
  }

  /** يوقف تحليل مباراة منتهية في نصها. ما حُلل منها يبقى، ويكمل إذا طُلبت ثانية. */
  pause(id: string): void {
    if (this.state(id).status === 'ready') return;
    this.#finished.delete(id);
    this.#analyzer.leave(id);
    for (const listener of this.#listeners) listener();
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

  async #readPasses(game: Reviewed, lines: readonly PositionLines[]): Promise<Passes | null> {
    const saved = await this.#database.readAnalysis(game.id).catch(() => null);
    if (belongsTo(saved, game) && saved.passes) return saved.passes;
    this.#analyzer.restore(game.id, game.moves, lines);
    const passes: Record<number, PositionLines> = {};
    const played = replay(game.moves);
    for (const [i, move] of played.entries()) {
      if (move.color === game.playerColor) continue;
      const fen = passNeededAfter(move, played[i - 1] ?? null);
      const answer = fen && (await this.#analyzer.probe(fen));
      if (fen && !answer) return null;
      if (answer) passes[i + 1] = answer;
      // نقلة نقلة، حتى لا تتجمد الشاشة وهي تُحسب
      await new Promise((resolve) => setTimeout(resolve));
    }
    await this.#extend(game.id, { passes });
    return passes;
  }

  /** يضيف إلى تحليل محفوظ. الإضافات بالدور، حتى لا تمسح واحدة الثانية. */
  #extend(id: string, change: Partial<AnalysisRecord>): Promise<void> {
    this.#extending = this.#extending.then(async () => {
      if (!this.#isSaved(id)) return;
      const saved = await this.#database.readAnalysis(id);
      if (saved) await this.#database.writeAnalysis({ ...saved, ...change });
    });
    // لم تُحفظ: تُحسب من جديد في المرة القادمة
    this.#extending = this.#extending.catch(() => undefined);
    return this.#extending;
  }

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
