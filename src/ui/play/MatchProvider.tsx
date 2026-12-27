import { createContext, useContext, useState, type ReactNode } from 'react';
import type { CoachId } from '../../coach/coaches';
import type { LocalData } from '../../data/localData';
import { player } from '../../data/player';
import type { GameRecord } from '../../data/records';
import { MaiaOpponent } from '../../engine/maia/opponent';
import { Match } from '../../engine/match';
import { useLocalData } from '../data';

export interface MatchSession {
  id: string;
  match: Match;
  coachId: CoachId;
}

interface NewMatch {
  coachId: CoachId;
  strength: number;
}

type GameStart = Omit<GameRecord, 'savedAt' | 'outcome'>;

/** randomUUID تحتاج https. على http من الواي فاي (التطوير) نبنيه من أرقام عشوائية. */
function newId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** المباراة المفتوحة. كل نقلة فيها تنحفظ، فإغلاق التطبيق لا يضيّعها. */
class MatchStore {
  readonly #opponent = new MaiaOpponent();
  readonly #data: LocalData;
  readonly #onChange: (session: MatchSession | null) => void;
  #current: MatchSession | null = null;

  constructor(data: LocalData, onChange: (session: MatchSession | null) => void) {
    this.#data = data;
    this.#onChange = onChange;
  }

  /** يكمل المباراة المفتوحة، أو المحفوظة الناقصة، أو يبدأ وحدة. */
  open(options: NewMatch): void {
    if (this.#current) return;
    const { unfinished } = this.#data.snapshot;
    if (unfinished) this.#start(unfinished);
    else this.startNew(options);
  }

  startNew({ coachId, strength }: NewMatch): void {
    this.leave();
    this.#start({
      id: newId(),
      startedAt: new Date().toISOString(),
      mode: 'free',
      coachId,
      strength,
      playerColor: this.#data.nextColor(),
      moves: [],
    });
  }

  /** يغلق المباراة المفتوحة، وتبقى محفوظة. */
  leave(): void {
    if (!this.#current) return;
    this.#current.match.abandon();
    this.#set(null);
  }

  #start(game: GameStart): void {
    const { id, startedAt, mode, coachId, strength, playerColor, moves } = game;
    const match = new Match({
      playerColor,
      strength,
      moves,
      playerPoints: player.points,
      opponent: this.#opponent,
    });
    let saved = { moves, outcome: match.view.outcome };
    match.subscribe(() => {
      const { moves: played, outcome } = match.view;
      if (played === saved.moves && outcome === saved.outcome) return;
      saved = { moves: played, outcome };
      const savedAt = new Date().toISOString();
      const base = { id, startedAt, savedAt, mode, coachId, strength, playerColor };
      this.#data.saveGame({ ...base, ...saved });
    });
    this.#set({ id, match, coachId });
    match.start();
  }

  #set(session: MatchSession | null): void {
    this.#current = session;
    this.#onChange(session);
  }
}

const MatchContext = createContext<{ session: MatchSession | null; store: MatchStore } | null>(
  null,
);

export function MatchProvider({ children }: { children: ReactNode }) {
  const data = useLocalData();
  const [session, setSession] = useState<MatchSession | null>(null);
  const [store] = useState(() => new MatchStore(data, setSession));
  return <MatchContext value={{ session, store }}>{children}</MatchContext>;
}

export function useMatchStore() {
  const context = useContext(MatchContext);
  if (!context) throw new Error('useMatchStore خارج MatchProvider');
  return context;
}
