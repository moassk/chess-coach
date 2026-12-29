import { answerOf } from '../../coach/placement/item';
import { itemEvidence, measureLevel } from '../../coach/placement/level';
import { pickItems } from '../../coach/placement/pick';
import { autoStrength } from '../../coach/strength';
import type { LocalData } from '../../data/localData';
import { loadPlacementBank } from '../../data/placementBank';
import type { PlacementRecord } from '../../data/records';
import { moveEvidence, type LevelEvidence } from '../../engine/maia/levels';
import type { MaiaOpponent } from '../../engine/maia/opponent';
import { Match, type Opponent } from '../../engine/match';
import { replay } from '../../engine/replay';
import { newId } from './matchStore';

/** المباراة القصيرة: كم نقلة لك. */
export const PLACEMENT_MOVES = 20;

/** المباراة القصيرة المفتوحة، أو حساب النتيجة بعدها. */
export interface PlacementSession {
  id: string;
  match: Match;
  /** null أثناء اللعب. وبعده كم نقلة قيست من كم */
  measuring: { done: number; total: number; failed: boolean } | null;
}

/** كم نقلة لعبتها أنت. */
export const ownMoves = ({ moves, playerColor }: PlacementRecord['game']): number =>
  playerColor === 'w' ? Math.ceil(moves.length / 2) : Math.floor(moves.length / 2);

/**
 * اختبار «اعرف مستواي»: 8 مواقف ثم 20 نقلة. كل جواب ونقلة تُحفظ فورًا، فالإغلاق يحفظ المكان.
 * وأنت تفكر يسأل Maia: أي قوة تلعب نقلتك التي قبلها؟ فلا ينتظر الحساب إلى النهاية.
 */
export class PlacementStore {
  readonly #data: LocalData;
  readonly #maia: MaiaOpponent;
  readonly #opponent: Opponent;
  readonly #onChange: (session: PlacementSession | null) => void;
  /** يُستدعى قبل حفظ النتيجة بلحظة، فتنتقل الشاشة لها مباشرة */
  readonly #onFinish: (id: string) => void;
  #session: PlacementSession | null = null;
  /** دليل كل نقلة لك برقمها، واحدة بعد واحدة حتى لا تؤخر رد الخصم */
  #evidence = new Map<number, Promise<LevelEvidence>>();
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    data: LocalData,
    maia: MaiaOpponent,
    opponent: Opponent,
    onChange: (session: PlacementSession | null) => void,
    onFinish: (id: string) => void,
  ) {
    this.#data = data;
    this.#maia = maia;
    this.#opponent = opponent;
    this.#onChange = onChange;
    this.#onFinish = onFinish;
  }

  /** اختبار جديد من رقم اختاره اللاعب، بمواقف لم تُسأل من قبل. */
  async start(chosen: number): Promise<void> {
    const bank = await loadPlacementBank();
    const { placements, choices } = this.#data.snapshot;
    const asked = placements.flatMap(({ items }) => items);
    const now = new Date().toISOString();
    this.#data.savePlacement({
      id: newId(),
      startedAt: now,
      savedAt: now,
      chosen,
      items: pickItems(bank, asked, Math.random).map(({ id }) => id),
      answers: [],
      game: {
        coachId: choices.coachId,
        strength: autoStrength(chosen),
        playerColor: placements.length % 2 === 0 ? 'w' : 'b',
        moves: [],
        resigned: false,
      },
      result: null,
    });
  }

  /** جواب الموقف الحالي. null: «ما أدري». */
  answer(record: PlacementRecord, move: string | null): void {
    if (record.answers.length >= record.items.length) return;
    this.#save({ ...record, answers: [...record.answers, move] });
  }

  /** يفتح المباراة القصيرة من مكانها. إذا كانت انتهت وبقي الحساب يكمله. */
  open(record: PlacementRecord): void {
    if (this.#session?.id === record.id) return;
    this.leave();
    const { playerColor, strength, moves, resigned } = record.game;
    const match = new Match({
      playerColor,
      strength,
      moves,
      playerPoints: record.chosen,
      opponent: this.#opponent,
    });
    this.#set({ id: record.id, match, measuring: null });
    let current = record;
    const update = () => {
      const { moves: played, outcome } = match.view;
      const gaveUp = outcome?.reason === 'resignation';
      // المباراة تنشر مئات التحديثات أثناء تحميل الخصم. لا نحسب إلا عند نقلة أو استسلام
      if (played === current.game.moves && gaveUp === current.game.resigned) return;
      current = { ...current, game: { ...current.game, moves: played, resigned: gaveUp } };
      this.#save(current);
      this.#measureMoves(current);
      if (outcome || ownMoves(current.game) >= PLACEMENT_MOVES) void this.#finish(current);
    };
    match.subscribe(update);
    if (resigned || ownMoves(record.game) >= PLACEMENT_MOVES || match.view.outcome) {
      void this.#finish(record);
      return;
    }
    this.#measureMoves(record);
    match.start();
  }

  /** بعد فشل الحساب. */
  retry(record: PlacementRecord): void {
    this.#evidence.clear();
    this.#queue = Promise.resolve();
    void this.#finish(record);
  }

  /** يترك المباراة، وتبقى محفوظة. */
  leave(): void {
    if (!this.#session) return;
    this.#session.match.abandon();
    this.#evidence.clear();
    this.#set(null);
  }

  #save(record: PlacementRecord): void {
    this.#data.savePlacement({ ...record, savedAt: new Date().toISOString() });
  }

  #measureMoves({ game }: PlacementRecord): Promise<LevelEvidence>[] {
    const mine = replay([...game.moves]).filter(({ color }) => color === game.playerColor);
    return mine.map(({ fenBefore, uci }, n) => {
      const known = this.#evidence.get(n);
      if (known) return known;
      const work = this.#queue.then(() =>
        moveEvidence((input) => this.#maia.evaluate(input), { fen: fenBefore, uci }, game.strength),
      );
      // فشل نقلة لا يوقف التي بعدها، والنتيجة تنتظرها كلها
      this.#queue = work.catch(() => undefined);
      this.#evidence.set(n, work);
      return work;
    });
  }

  async #finish(record: PlacementRecord): Promise<void> {
    const session = this.#session;
    if (!session || (session.measuring && !session.measuring.failed)) return;
    session.match.abandon();
    const moves = this.#measureMoves(record);
    const total = moves.length;
    let done = 0;
    // نقلة تنجح بعد فشل أخرى لا تخفي الفشل
    let failed = false;
    const show = () => {
      if (this.#session?.id === record.id) {
        this.#set({ ...session, measuring: { done, total, failed } });
      }
    };
    show();
    try {
      for (const move of moves) {
        void move.then(
          () => {
            done += 1;
            show();
          },
          () => undefined,
        );
      }
      const [bank, played] = await Promise.all([loadPlacementBank(), Promise.all(moves)]);
      // خرج قبل أن يكتمل: يُحسب لما يرجع
      if (this.#session?.id !== record.id) return;
      const solved = record.items.flatMap((id, i) => {
        const item = bank.find((one) => one.id === id);
        return item ? [itemEvidence(item, record.answers[i] === answerOf(item))] : [];
      });
      const { level, margin } = measureLevel([...solved, ...played]);
      this.#onFinish(record.id);
      this.#save({ ...record, result: { finishedAt: new Date().toISOString(), level, margin } });
      this.leave();
    } catch {
      failed = true;
      show();
    }
  }

  #set(session: PlacementSession | null): void {
    this.#session = session;
    this.#onChange(session);
  }
}
