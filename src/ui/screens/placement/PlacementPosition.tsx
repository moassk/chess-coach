import { useEffect, useMemo, useState } from 'react';
import type { PlacementItem } from '../../../coach/placement/item';
import { loadPlacementBank } from '../../../data/placementBank';
import type { PlacementRecord } from '../../../data/records';
import { Game } from '../../../engine/game';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { SaveWarning } from '../../components/SaveWarning';
import { CloseButton, TopBar } from '../../components/TopBar';
import { counter } from '../../format';
import { usePlacement } from '../../play/MatchProvider';
import { PromotionChoices } from '../../play/PlaySlot';
import { usePlayerMove } from '../../play/usePlayerMove';
import { navigate } from '../../router';
import { useAppState } from '../../state';
import { PLACEMENT_TITLE } from './PlacementScreen';

const COLOR_NAME = { w: 'بالأبيض', b: 'بالأسود' } as const;

/** البنك بعد أن ينزل. null إلى ذلك الحين. */
export function usePlacementBank(): readonly PlacementItem[] | null {
  const [bank, setBank] = useState<readonly PlacementItem[] | null>(null);
  useEffect(() => void loadPlacementBank().then(setBank), []);
  return bank;
}

/** موقف واحد من الاختبار، كما في الصورة 07. لا يقول صح ولا غلط. */
export function PlacementPosition({ record }: { record: PlacementRecord }) {
  const bank = usePlacementBank();
  const item = bank?.find(({ id }) => id === record.items[record.answers.length]);
  return item ? <Question record={record} item={item} /> : null;
}

function Question({ record, item }: { record: PlacementRecord; item: PlacementItem }) {
  const { tests } = usePlacement();
  const { settings } = useAppState();
  const game = useMemo(() => new Game([], item.fen), [item]);
  const { position } = game;
  const { turn } = position;
  const answer = (move: string | null) => tests.answer(record, move);
  const move = usePlayerMove(
    { playerColor: turn, play: answer, preview: (from, to) => game.preview(from, to) },
    { position, outcome: position.outcome },
    settings.confirmMove,
  );
  const [number, total] = [record.answers.length + 1, record.items.length];
  const last = [item.last.slice(0, 2), item.last.slice(2, 4)] as const;

  /** مكان واحد تحت الرقعة: الجملة، أو التأكيد، أو الترقية. «ما أدري» تحته دائمًا */
  const slot = () => {
    if (move.pending?.promotion) return <PromotionChoices move={move} color={turn} />;
    if (move.pending) {
      return (
        <div className="play-slot play-slot--confirm">
          <Button look="primary" onClick={move.confirm}>
            العبها
          </Button>
          <Button onClick={move.takeBack}>رجّعها</Button>
        </div>
      );
    }
    return (
      <p className="placement-note">
        ما نقول لك الصح والخطأ الحين. تشوف النتيجة بعد ما تخلص.
      </p>
    );
  };

  return (
    <main className="fit">
      <div className="fit-body placement">
        <TopBar
          title={PLACEMENT_TITLE}
          start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
          end={<span className="placement-count">{counter(number, total)}</span>}
        />
        <div className="placement-head">
          <div
            className="placement-progress"
            role="img"
            aria-label={`السؤال ${counter(number, total)}`}
          >
            {Array.from({ length: total }, (_, i) => (
              <div key={i} className={i < number ? 'is-done' : ''} />
            ))}
          </div>
          <div className="placement-question">
            <h2>دورك {COLOR_NAME[turn]}. وش تلعب؟</h2>
            <p>حرّك القطعة على الرقعة. خذ وقتك.</p>
          </div>
        </div>
        <GameBoard {...move.board} {...(move.pending ? {} : { last })} flipped={turn === 'b'} />
        <div className="placement-slot">{slot()}</div>
        <SaveWarning />
        <div className="page-end placement-actions">
          <Button className="placement-skip" onClick={() => answer(null)}>
            ما أدري، التالي
          </Button>
        </div>
      </div>
    </main>
  );
}
