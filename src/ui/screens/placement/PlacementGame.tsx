import { useEffect, useSyncExternalStore } from 'react';
import { COACHES } from '../../../coach/coaches';
import type { PlacementRecord } from '../../../data/records';
import { Button, SmallButton } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { SaveWarning } from '../../components/SaveWarning';
import { CloseButton } from '../../components/TopBar';
import { useSavedData } from '../../data';
import { counter } from '../../format';
import { usePlacement } from '../../play/MatchProvider';
import { ownMoves, PLACEMENT_MOVES, type PlacementSession } from '../../play/placementStore';
import { PlaySlot } from '../../play/PlaySlot';
import { QuietLayout } from '../../play/QuietLayout';
import { usePlayerMove } from '../../play/usePlayerMove';
import { useTable } from '../../play/useTable';
import { SURE_TEXT, useTwoStep } from '../../play/useTwoStep';
import { navigate } from '../../router';
import { useAppState } from '../../state';
import { PLACEMENT_TITLE } from './PlacementScreen';

/** المباراة القصيرة بعد المواقف: 20 نقلة ضد Maia، والمدرب ساكت. */
export function PlacementGame({ record }: { record: PlacementRecord }) {
  const { test, tests } = usePlacement();
  // عند فتح الشاشة فقط: يكمل من مكانها
  useEffect(() => {
    tests.open(record);
    return () => tests.leave();
  }, []);
  if (test?.id !== record.id) return null;
  return <ShortGame record={record} session={test} />;
}

function ShortGame({ record, session }: { record: PlacementRecord; session: PlacementSession }) {
  const { tests } = usePlacement();
  const { match, measuring } = session;
  const view = useSyncExternalStore(match.subscribe, () => match.view);
  const { settings } = useAppState();
  const { saveFailed } = useSavedData();
  const move = usePlayerMove(match, view, settings.confirmMove);
  const { table, boardOver } = useTable({ moves: view.moves, playerColor: match.playerColor, move });
  const resign = useTwoStep(() => match.resign());
  const { position, outcome, thinking, failed } = view;
  const over = measuring !== null;
  const myTurn = !over && !outcome && !thinking && !failed;
  const number = Math.min(PLACEMENT_MOVES, ownMoves(record.game) + 1);

  const idle = saveFailed ? (
    <div className="page-end play-slot">
      <SaveWarning />
    </div>
  ) : (
    <p className="page-end quiet-note">
      مباراة قصيرة: نقلتك {counter(number, PLACEMENT_MOVES)}. المدرب ساكت، وبعدها نتيجتك.
    </p>
  );

  return (
    <QuietLayout
      title={PLACEMENT_TITLE}
      start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
      end={
        over || outcome ? undefined : (
          <SmallButton
            className="resign"
            look={resign.armed ? 'danger' : 'surface'}
            onClick={resign.press}
          >
            {resign.armed ? SURE_TEXT : 'استسلام'}
          </SmallButton>
        )
      }
      coach={COACHES[record.game.coachId]}
      strength={match.strength}
      opponentNote={thinking && !over ? 'يفكّر' : undefined}
      board={<GameBoard {...boardOver(move.board)} />}
      table={table}
      playerNote={myTurn ? 'دورك' : undefined}
      moves={position.sans}
      playerColor={match.playerColor}
      slot={
        measuring ? (
          <Measuring measuring={measuring} onRetry={() => tests.retry(record)} />
        ) : (
          <PlaySlot
            mode="free"
            view={{ ...view, outcome: null }}
            move={move}
            playerColor={match.playerColor}
            onRetry={() => match.retry()}
            onSeeResult={() => undefined}
            onNewGame={() => undefined}
            idle={idle}
          />
        )
      }
    />
  );
}

interface MeasuringProps {
  measuring: NonNullable<PlacementSession['measuring']>;
  onRetry: () => void;
}

function Measuring({ measuring: { done, total, failed }, onRetry }: MeasuringProps) {
  if (failed) {
    return (
      <div className="page-end play-slot play-slot--notice" role="status">
        <div>
          <p className="play-slot-title">ما قدرنا نحسب مستواك</p>
          <p className="play-slot-note">أجوبتك ونقلاتك محفوظة.</p>
        </div>
        <Button look="primary" onClick={onRetry}>
          حاول مرة ثانية
        </Button>
      </div>
    );
  }
  return (
    <div className="page-end play-slot play-slot--download" role="status">
      <p className="play-slot-note">خلصت. نحسب مستواك من نقلاتك.</p>
      <progress max={Math.max(1, total)} value={done} aria-label="حساب المستوى" />
    </div>
  );
}
