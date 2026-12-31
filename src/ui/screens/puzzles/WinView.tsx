import { arrow, stepBoard } from '../talk/talkBoard';
import { dayOf } from '../../../coach/drills/schedule';
import { uciSquares } from '../../../coach/moves';
import { winKey } from '../../../coach/wins/schedule';
import { introText, LOST_TITLE, PLAY_ON, retriesText, WON_TITLE, wonNote } from '../../../coach/wins/words';
import type { GameRecord } from '../../../data/records';
import type { BoardProps } from '../../board/Board';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { PlayIcon } from '../../components/icons';
import { useSavedData } from '../../data';
import { counter, percent } from '../../format';
import { ArrowsButton, DrawNotice } from '../../play/PlayTools';
import { PromotionChoices } from '../../play/PlaySlot';
import { useDrawing } from '../../play/useDrawing';
import { usePlayerMove } from '../../play/usePlayerMove';
import { useAppState } from '../../state';
import { DrillFrame } from '../drills/DrillFrame';
import { useShow } from '../talk/useShow';
import { leaveWins, WINS_TITLE } from './puzzleNames';
import { useWinView } from './useWin';
import { RETRIES, type WinStore } from './winStore';

interface WinViewProps {
  store: WinStore;
  game: GameRecord;
  /** الموقف التالي، أو null: لا غيره */
  onNext: (() => void) | null;
}

/** «كمّل الفوز» على الشاشة، بترتيب التمرين نفسه. */
export function WinView({ store, game, onNext }: WinViewProps) {
  const view = useWinView(store);
  const { settings } = useAppState();
  const { practice } = useSavedData();
  const { phase, position, loss } = view;
  const { playerColor: color } = game;
  const isFlipped = color === 'b';
  const isMine = phase === 'mine';
  const move = usePlayerMove(
    { playerColor: color, preview: (from, to) => store.preview(from, to), play: (uci) => store.play(uci) },
    // قبل حكم المحرك الدور للخصم على الرقعة، فلا يُلعب شيء
    { position, outcome: position.outcome ?? (isMine || phase === 'his' || phase === 'judging' ? null : { winner: null, reason: 'resignation' }) },
    settings.confirmMove,
  );
  const drawing = useDrawing(`${position.sans.length}-${phase}`, color);
  const steps = loss?.best?.steps ?? [];
  const show = useShow(steps.length);
  const step = show.at === null ? null : (steps[show.at] ?? null);

  const board = (): BoardProps => {
    if (step) return stepBoard(step, `show-${show.at}`);
    if (!loss) return isMine ? drawing.on(move.board, isFlipped) : move.board;
    const shown = loss.best?.uci ?? loss.uci;
    const { fen, checkedKing } = store.positionAt(loss.ply, shown);
    const arrows = loss.best ? [arrow(shown, 'best')] : loss.reply ? [arrow(loss.reply, 'his')] : [];
    return { fen, last: uciSquares(shown), check: checkedKing, arrows };
  };

  const text = () => {
    if (step) return step.text;
    if (loss) return loss.best ? loss.best.text : loss.text;
    if (phase === 'won') return `${WON_TITLE}. زين عليك.`;
    return view.hasPlayed || view.retriesLeft < RETRIES ? PLAY_ON : introText(position.fen, color);
  };

  const notice = (title: string, note: string, button: { name: string; onClick: () => void }) => (
    <div className="page-end play-slot play-slot--notice" role="status">
      <div>
        <p className="play-slot-title">{title}</p>
        <p className="play-slot-note">{note}</p>
      </div>
      <Button look="primary" onClick={button.onClick}>
        {button.name}
      </Button>
    </div>
  );
  const done = onNext ? { name: 'التالي', onClick: onNext } : { name: 'خلصنا', onClick: leaveWins };

  const actions = () => {
    if (step) {
      return (
        <div className="page-end drill-actions drill-actions--two">
          <Button look="primary" onClick={show.close}>
            ارجع للجواب
          </Button>
          <Button onClick={show.open}>أعدها</Button>
        </div>
      );
    }
    if (phase === 'won') {
      const due = practice.get(winKey(game.id))?.due ?? null;
      return notice(WON_TITLE, wonNote(dayOf(new Date()), due), done);
    }
    if (phase === 'lost') return notice(LOST_TITLE, retriesText(view.retriesLeft), { name: 'أعد من هنا', onClick: () => store.retry() });
    if (phase === 'answer') {
      return (
        <div className={`page-end drill-actions ${steps.length > 0 ? 'drill-actions--two' : ''}`}>
          <Button look="primary" onClick={done.onClick}>
            {done.name}
          </Button>
          {steps.length > 0 && (
            <Button className="drill-show" onClick={show.open}>
              <PlayIcon />
              ورّني وش يصير
            </Button>
          )}
        </div>
      );
    }
    if (phase === 'failed') {
      return notice('خصمك ما قدر يلعب', 'موقفك في مكانه.', { name: 'حاول مرة ثانية', onClick: () => store.again() });
    }
    if (move.pending?.promotion) return <PromotionChoices move={move} color={color} />;
    if (move.pending) {
      return (
        <div className="page-end play-slot play-slot--confirm">
          <Button look="primary" onClick={move.confirm}>
            العبها
          </Button>
          <Button onClick={move.takeBack}>رجّعها</Button>
        </div>
      );
    }
    if (view.download !== null) {
      return (
        <div className="page-end play-slot play-slot--download" role="status">
          <p className="play-slot-note">
            ينزل خصمك أول مرة: <span dir="ltr">{percent(Math.round(view.download * 100))}</span>
          </p>
          <progress max={1} value={view.download} aria-label="تحميل الخصم" />
        </div>
      );
    }
    return <div className="page-end win-quiet" />;
  };

  return (
    <DrillFrame
      title={WINS_TITLE}
      onLeave={leaveWins}
      count={step ? counter((show.at ?? 0) + 1, steps.length) : undefined}
      coachId={game.coachId}
      text={text()}
    >
      <GameBoard {...board()} flipped={isFlipped} />
      <div className="player-row drill-row">
        <span className="drill-notes">{loss?.best && <span className="drill-note">{LOST_TITLE}</span>}</span>
        <div className="play-tools">{isMine && <ArrowsButton drawing={drawing} />}</div>
      </div>
      {isMine && drawing.isOn && <DrawNotice drawing={drawing} />}
      {actions()}
    </DrillFrame>
  );
}
