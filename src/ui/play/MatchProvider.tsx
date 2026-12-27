import { createContext, useContext, useState, type ReactNode } from 'react';
import type { CoachId } from '../../coach/coaches';
import { player } from '../../data/player';
import { otherColor, type Color } from '../../engine/game';
import { MaiaOpponent } from '../../engine/maia/opponent';
import { Match } from '../../engine/match';

export interface MatchSession {
  id: number;
  match: Match;
  coachId: CoachId;
}

interface NewMatch {
  coachId: CoachId;
  strength: number;
}

/**
 * المباراة الحالية خارج الشاشة، فالرجوع بالغلط من المتصفح لا يضيّعها.
 * الحفظ على الجهاز في الجزء 5، فتحديث الصفحة يبدأ من جديد.
 */
class MatchStore {
  readonly #opponent = new MaiaOpponent();
  #current: MatchSession | null = null;
  #lastId = 0;
  #nextColor: Color = 'w';
  readonly #onChange: (session: MatchSession | null) => void;

  constructor(onChange: (session: MatchSession | null) => void) {
    this.#onChange = onChange;
  }

  /** يكمل المباراة الموجودة، أو يبدأ وحدة إذا ما فيه. */
  open(options: NewMatch): void {
    if (!this.#current) this.startNew(options);
  }

  startNew({ coachId, strength }: NewMatch): void {
    this.leave();
    this.#lastId += 1;
    const match = new Match({
      playerColor: this.#nextColor,
      strength,
      playerPoints: player.points,
      opponent: this.#opponent,
    });
    this.#set({ id: this.#lastId, match, coachId });
    match.start();
  }

  /** يترك المباراة. اللون يتبدل فقط إذا انلعبت فيها نقلة. */
  leave(): void {
    const match = this.#current?.match;
    if (!match) return;
    match.abandon();
    if (match.view.position.sans.length > 0) this.#nextColor = otherColor(match.playerColor);
    this.#set(null);
  }

  /** بعد «امسح التقدم»: أول مباراة بالأبيض من جديد. */
  reset(): void {
    this.leave();
    this.#nextColor = 'w';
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
  const [session, setSession] = useState<MatchSession | null>(null);
  const [store] = useState(() => new MatchStore(setSession));
  return <MatchContext value={{ session, store }}>{children}</MatchContext>;
}

export function useMatchStore() {
  const context = useContext(MatchContext);
  if (!context) throw new Error('useMatchStore خارج MatchProvider');
  return context;
}
