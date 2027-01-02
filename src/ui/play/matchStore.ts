import type { CoachId } from '../../coach/coaches';
import { autoStrength } from '../../coach/strength';
import { TRAINING_WORDS } from '../../coach/abuSaleh';
import { EMPTY_LOG, Trainer } from '../../coach/trainer';
import type { Analyses } from '../../data/analyses';
import type { LocalData } from '../../data/localData';
import { isVoided, type GameRecord, type PlayMode } from '../../data/records';
import { Match, type Opponent } from '../../engine/match';
import { MoveClock } from '../../engine/moveClock';

export interface MatchSession {
  id: string;
  mode: PlayMode;
  match: Match;
  coachId: CoachId;
  /** في التدريب فقط. الهادي والمصنفة بلا مدرب أصلًا، فلا يقدر يتكلم */
  trainer: Trainer | null;
}

interface NewMatch {
  mode: PlayMode;
  coachId: CoachId;
  /** قوة المدرب المختارة. المصنفة لا تأخذها: خصمها أقرب 100 لنقاطك دائمًا */
  strength: number;
  /** تكمل من آخر خط افتتاحية: نقلاته ولونك فيه. في التدريب */
  from?: Required<Pick<GameRecord, 'opening' | 'moves' | 'playerColor'>>;
}

type GameStart = Omit<GameRecord, 'savedAt' | 'outcome'>;

/** معرّف سجل جديد. randomUUID تحتاج https. على http من الواي فاي (التطوير) نبنيه من أرقام عشوائية. */
export function newId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** المباراة المفتوحة. كل نقلة فيها تنحفظ، فإغلاق التطبيق لا يضيّعها. */
export class MatchStore {
  /** واحد لكل المباريات. رده قبل أي تحليل */
  readonly #opponent: Opponent;
  readonly #data: LocalData;
  readonly #analyses: Analyses;
  readonly #onChange: (session: MatchSession | null) => void;
  #current: MatchSession | null = null;
  /** يوقف ساعة المباراة المفتوحة عن متابعة إخفاء الصفحة */
  #stopClock: () => void = () => undefined;

  constructor(
    data: LocalData,
    analyses: Analyses,
    opponent: Opponent,
    onChange: (session: MatchSession | null) => void,
  ) {
    this.#data = data;
    this.#analyses = analyses;
    this.#opponent = opponent;
    this.#onChange = onChange;
  }

  /** يكمل مباراة هذا الوضع المفتوحة، أو المحفوظة الناقصة، أو يبدأ وحدة. المنتهية لا تُفتح من جديد. */
  open(options: NewMatch): void {
    if (this.#current?.mode === options.mode && this.#isOngoing(this.#current)) return;
    this.leave();
    const unfinished = this.#data.snapshot.unfinished[options.mode];
    if (unfinished) this.#start(unfinished);
    else this.startNew(options);
  }

  /** المفتوحة لم تنتهِ هنا، ولا أنهتها أو أكملتها نسخة احتياطية رجعت وهي مفتوحة. */
  #isOngoing({ id, match }: MatchSession): boolean {
    const saved = this.#data.snapshot.games.find((game) => game.id === id);
    if (match.view.outcome || saved?.outcome || saved?.abandoned) return false;
    return !saved || saved.moves.length <= match.view.moves.length;
  }

  /**
   * مصنفة ناقصة تُكمل أولًا، فلا يهرب أحد من خسارة بمباراة جديدة. والناقصة في غيرها تنتهي بلا نتيجة،
   * والشاشة تسأل قبلها.
   */
  startNew({ mode, coachId, strength, from }: NewMatch): void {
    this.leave();
    const { unfinished, rating } = this.#data.snapshot;
    if (mode === 'rated' && unfinished.rated) return this.#start(unfinished.rated);
    if (mode !== 'rated') this.#data.abandonUnfinished(mode);
    this.#start({
      id: newId(),
      startedAt: new Date().toISOString(),
      mode,
      coachId,
      strength: mode === 'rated' ? autoStrength(rating.points) : strength,
      playerColor: this.#data.nextColor(mode),
      moves: [],
      ...from,
    }, from !== undefined);
  }

  /** يغلق المباراة المفتوحة، وتبقى محفوظة. */
  leave(): void {
    if (!this.#current) return;
    this.#current.match.abandon();
    this.#current.trainer?.close();
    this.#stopClock();
    this.#analyses.leave(this.#current.id);
    this.#set(null);
  }

  /** isFresh: بدأت الآن من آخر خط افتتاحية، ولم تكن محفوظة */
  #start(game: GameStart, isFresh = false): void {
    const { id, startedAt, mode, coachId, strength, playerColor, moves, opening } = game;
    const trainer = mode === 'training' ? this.#trainerFor(game, isFresh) : null;
    const match = new Match({
      playerColor,
      strength,
      moves,
      playerPoints: this.#data.snapshot.rating.points,
      opponent: this.#opponent,
      ...(trainer ? { referee: trainer.judge } : {}),
    });

    const clock = this.#startClock();
    // زمن كل نقلة لي بموقفها. ما لُعب قبل أن نقيس null
    const own = (ply: number) => ply % 2 === (playerColor === 'w' ? 0 : 1);
    const times = new Map<number, number | null>();
    for (const [i, time] of (game.times ?? []).entries()) times.set(i * 2 + (playerColor === 'w' ? 0 : 1), time);
    const timesOf = (played: readonly string[]) =>
      [...played.keys()].filter(own).map((ply) => times.get(ply) ?? null);
    const tick = () => {
      const { position, moves: played, outcome } = match.view;
      const isMine = !outcome && !position.outcome && position.turn === playerColor;
      const last = played.length - 1;
      clock.turn(isMine ? played.length : null);
      if (!isMine && own(last)) times.set(last, clock.spent(last) ?? times.get(last) ?? null);
    };
    match.subscribe(tick);
    tick();

    let saved = { moves, outcome: match.view.outcome, log: trainer?.log };
    let analyzed = moves;
    const analyze = (played: readonly string[], over: boolean) => {
      // استسلام مبكر: ملغاة، فلا تُحلل
      if (isVoided({ moves: played, outcome: match.view.outcome, playerColor })) return this.#analyses.leave(id);
      this.#analyze(id, played, over);
    };
    const save = () => {
      const { moves: played, outcome, position, stopped } = match.view;
      if (played !== analyzed || outcome !== saved.outcome) {
        analyzed = played;
        analyze(played, outcome !== null);
      }
      // جمود ينتظر قرار المدرب: لو حُفظ الآن وأُغلق التطبيق لصارت مباراة منتهية بلا نتيجة
      if (position.outcome && !outcome && !stopped) return;
      // المدرب يعرض العقاب والنقلة سترجع: لو أُغلق التطبيق الآن يكمل من قبلها
      const kept = stopped ? played.slice(0, -1) : played;
      const log = trainer?.log;
      const isSame = kept.join() === saved.moves.join() && outcome === saved.outcome;
      if (isSame && log === saved.log) return;
      saved = { moves: kept, outcome, log };
      const savedAt = new Date().toISOString();
      const base = { id, startedAt, savedAt, mode, coachId, strength, playerColor };
      const training = log ? { training: log } : {};
      const from = opening === undefined ? {} : { opening };
      this.#data.saveGame({ ...base, moves: kept, outcome, ...training, times: timesOf(kept), ...from });
    };
    match.subscribe(save);
    // مباراة محفوظة ناقصة: نلحق ما فات من تحليلها
    if (moves.length > 0) this.#analyze(id, moves, match.view.outcome !== null);
    if (trainer) {
      // بعد save، لأن المدرب يسأل عن الموقف والتحليل لازم يعرف النقلة قبله
      match.subscribe(() => trainer.follow());
      trainer.subscribe(save);
      trainer.attach(match);
    }
    this.#set({ id, mode, match, coachId, trainer });
    match.start();
  }

  /** ساعة لا تحسب وقت إخفاء الصفحة: الخروج للتطبيقات، أو لسان ثانٍ. */
  #startClock(): MoveClock {
    const clock = new MoveClock();
    const watch = () => clock.hidden(document.visibilityState === 'hidden');
    watch();
    document.addEventListener('visibilitychange', watch);
    this.#stopClock = () => document.removeEventListener('visibilitychange', watch);
    return clock;
  }

  #trainerFor({ playerColor, training }: GameStart, isFresh: boolean): Trainer {
    const settings = () => this.#data.snapshot.choices.settings;
    return new Trainer({
      playerColor,
      engine: this.#analyses,
      limit: () => settings().coachStops,
      style: () => settings().coachStyle,
      log: training ?? EMPTY_LOG,
      ...(isFresh ? { opening: TRAINING_WORDS.fromOpening } : {}),
    });
  }

  /** بصمت أثناء اللعب. الشاشات تقرأه بعد النهاية فقط. */
  #analyze(id: string, moves: readonly string[], over: boolean): void {
    if (over) this.#analyses.finish({ id, moves });
    else this.#analyses.follow(id, moves);
  }

  #set(session: MatchSession | null): void {
    this.#current = session;
    this.#onChange(session);
  }
}
