import { useEffect } from 'react';
import type { WonPosition } from '../../../coach/wins/collect';
import type { GameRecord } from '../../../data/records';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { useSavedData } from '../../data';
import { replacePath, useQuery } from '../../router';
import { DrillFrame } from '../drills/DrillFrame';
import { START_FEN } from '../drills/DrillsScreen';
import { leaveWins, WINS_TITLE, winPath } from './puzzleNames';
import { useWin, useWins } from './useWin';
import { WinView } from './WinView';
import './win-play.css';

/** موقف «كمّل الفوز» في الرابط، أو أول ما حان وقته. */
export function WinPlayScreen() {
  const asked = useQuery().get('game');
  const { wins, ready, isReady } = useWins();
  const { games, choices } = useSavedData();
  const position = asked ? wins.find(({ gameId }) => gameId === asked) : ready[0];
  const game = games.find(({ id }) => id === position?.gameId);
  // يثبت في الرابط: بعد الضياع أو الفوز موعده يتغيّر، ولا تتبدّل الشاشة تحتك
  const pinned = asked ? null : (position?.gameId ?? null);
  useEffect(() => {
    if (pinned) replacePath(winPath(pinned));
  }, [pinned]);
  if (!position || !game) {
    return (
      <DrillFrame
        title={WINS_TITLE}
        onLeave={leaveWins}
        coachId={choices.coachId}
        text={isReady ? 'ما فيه موقف حان وقته الحين.' : 'أشوف مبارياتك…'}
      >
        <GameBoard fen={START_FEN} />
        {isReady && (
          <div className="page-end drill-actions">
            <Button look="primary" onClick={leaveWins}>
              خلصنا
            </Button>
          </div>
        )}
      </DrillFrame>
    );
  }
  const next = ready.find(({ gameId }) => gameId !== game.id);
  return (
    <WinGame
      key={game.id}
      position={position}
      game={game}
      onNext={next ? () => replacePath(winPath(next.gameId)) : null}
    />
  );
}

function WinGame({ position, game, onNext }: { position: WonPosition; game: GameRecord; onNext: (() => void) | null }) {
  const store = useWin(position, game);
  return store && <WinView store={store} game={game} onNext={onNext} />;
}
