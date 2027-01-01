import { useEffect, useState, useSyncExternalStore } from 'react';
import { COACHES, TRAINING_COACH } from '../../coach/coaches';
import { VOIDED } from '../../coach/outcome';
import type { Trainer, TrainerView } from '../../coach/trainer';
import { MODES } from '../../data/modes';
import { isVoided, wouldBeVoided } from '../../data/records';
import type { BoardProps } from '../board/Board';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { moveNames, MovesTable } from '../components/MovesTable';
import { RecentMoves } from '../components/RecentMoves';
import { SAVE_FAILED_NOTE } from '../components/SaveWarning';
import { CloseButton, SettingsButton, TopBar } from '../components/TopBar';
import { useSavedData } from '../data';
import { useMatchStore } from '../play/MatchProvider';
import type { MatchSession } from '../play/matchStore';
import { PlaySlot } from '../play/PlaySlot';
import { PlayNotice, PlayTools } from '../play/PlayTools';
import { usePlayerMove } from '../play/usePlayerMove';
import { useTable } from '../play/useTable';
import { navigate } from '../router';
import { useAppState } from '../state';
import { CoachName, PlayerRow } from './PlayParts';
import { ThinkingSteps } from './ThinkingSteps';
import './play.css';
import './training.css';

/** مباراة كاملة ضد أبو صالح: يعلّق ويسأل ويوقفك. التدريب معه وحده إلى الخطوة 8. */
export function TrainingScreen() {
  const { session, store } = useMatchStore();
  const { strengthOf } = useAppState();
  const strength = strengthOf(TRAINING_COACH).value;

  // عند فتح الشاشة فقط: يكمل مباراة التدريب الموجودة أو يبدأ وحدة
  useEffect(() => {
    store.open({ mode: 'training', coachId: TRAINING_COACH, strength });
  }, []);

  if (!session?.trainer) return null;
  return (
    <LiveTraining
      key={session.id}
      session={session}
      trainer={session.trainer}
      onExit={() => {
        navigate('/');
        store.leave();
      }}
      // open لا startNew: ناقصة أقدم في الوضع نفسه تُكمل، ولا تُنهى بلا سؤال
      onNewGame={() => store.open({ mode: 'training', coachId: TRAINING_COACH, strength })}
    />
  );
}

/** يحجز السطر فاضيًا على الكمبيوتر */
const NO_TEXT = '\u00a0';

const ignore = () => undefined;

/** ما تعرضه الرقعة: المباراة، أو سؤال ينتظر ضغطة، أو العقاب. */
function boardOf(board: BoardProps, coach: TrainerView, trainer: Trainer): BoardProps {
  const { focus, asking, showing, demo, think } = coach;
  if (!asking && !showing) return { ...board, focus };
  const onTap = (square: string) => trainer.answer(square);
  const input = { onTap, canGrab: () => false, onGrab: ignore, onDrop: ignore };
  const still = { ...board, focus, input, selected: think?.chosen ?? null, targets: [] };
  const [step] = demo?.steps ?? [];
  if (!demo || !step) return still;
  const slide = { key: `demo-${step.from}${step.to}`, steps: demo.steps };
  return { ...still, fen: demo.fen, last: [step.from, step.to], check: null, slide };
}

interface LiveTrainingProps {
  session: MatchSession;
  trainer: Trainer;
  onExit: () => void;
  onNewGame: () => void;
}

function LiveTraining({ session: { match, coachId }, trainer, onExit, onNewGame }: LiveTrainingProps) {
  const view = useSyncExternalStore(match.subscribe, () => match.view);
  const coach = useSyncExternalStore(trainer.subscribe, () => trainer.view);
  const { settings } = useAppState();
  const { saveFailed } = useSavedData();
  const move = usePlayerMove(match, view, settings.confirmMove);
  const [leaving, setLeaving] = useState(false);
  const { position, outcome } = view;
  const { speech, asking, showing, choosing, think } = coach;
  const isOff = isVoided({ moves: view.moves, outcome, playerColor: match.playerColor });
  // الخطة تبقى في السطر الصغير، إلا إذا احتاجه المدرب لحظة
  const plan = outcome ? undefined : (coach.plan ?? undefined);
  const more = speech.more ?? (saveFailed ? SAVE_FAILED_NOTE : plan);

  const { table, isBrowsing, boardOver } = useTable({
    moves: view.moves,
    playerColor: match.playerColor,
    move,
    // كل سؤال جديد، والعقاب، و«وش أسوي؟»: على الجوال خطواته مكان زر «أسهم» نفسه
    needsYou: asking || think ? `سؤال ${think?.current ?? ''}` : showing || choosing ? 'توقف' : null,
  });

  // سؤال المدرب يصل بعد رده بلحظة، وقد تكون اخترت قطعة. الضغطة صارت جوابًا، لا نقلة
  useEffect(() => {
    if (asking) move.reset();
  }, [asking]);

  const isVoid = wouldBeVoided({ moves: view.moves, playerColor: match.playerColor });
  const canContinue = !outcome && match.canUndo;
  const question = leaving && canContinue && (
    <div className="page-end play-slot play-slot--leave">
      <Button look="primary" onClick={onExit}>
        أكمّلها بعدين
      </Button>
      <Button onClick={() => match.resign()}>{isVoid ? VOIDED.action : 'أنهيها'}</Button>
    </div>
  );
  // كش مات فاتك مرتين: نقلتك واقفة وتختار
  const choice = choosing && (
    <div className="page-end play-slot play-slot--leave">
      <Button look="primary" onClick={() => void trainer.showMate()}>
        ورّني
      </Button>
      <Button onClick={() => trainer.keepMove()}>كمّل بنقلتي</Button>
    </div>
  );
  // وأنت تتفرج: كلامه عن الموقف الحالي، لا عن الذي على الرقعة
  const isAway = showing || isBrowsing;
  const actions = (
    <div className="page-end play-actions">
      <Button
        look={think || isBrowsing ? 'surface' : 'primary'}
        disabled={isAway}
        onClick={() => void trainer.why()}
      >
        ليش؟
      </Button>
      <Button
        look={think ? 'primary' : 'surface'}
        disabled={isAway}
        onClick={() => void trainer.think()}
      >
        وش أسوي؟
      </Button>
      <Button disabled={isAway || !match.canUndo} onClick={() => trainer.undo()}>
        تراجع
      </Button>
    </div>
  );

  return (
    <main className="fit">
      <div className={`fit-body play play--training ${think ? 'play--think' : ''}`}>
        <TopBar
          title={MODES.training.title}
          start={
            <CloseButton
              label="خروج"
              // مباراة لم تلعب فيها لا يوجد فيها ما تنهيه
              onClick={() => (canContinue ? setLeaving(!leaving) : onExit())}
            />
          }
          end={<SettingsButton />}
        />
        <section className="coach-talk">
          <Avatar coach={COACHES[coachId]} size="medium" />
          <CoachName coach={COACHES[coachId]} strength={match.strength} />
          <div className="speech" aria-live="polite">
            <p className="speech-text">{isOff ? VOIDED.speech : speech.text}</p>
            <p className="speech-more">{more ?? NO_TEXT}</p>
          </div>
        </section>
        <GameBoard {...boardOver(boardOf(move.board, coach, trainer))} />
        {think && <ThinkingSteps steps={think.steps} current={think.current} />}
        <PlayerRow note={more} tools={<PlayTools {...table} />} />
        {table.browse.shown || table.drawing.isOn ? (
          <PlayNotice {...table} opponent={COACHES[coachId].name} />
        ) : (
          !think && <RecentMoves moves={position.sans} />
        )}
        {!think && (
          <MovesTable
            moves={position.sans}
            {...moveNames(match.playerColor, COACHES[coachId].name)}
            shown={table.browse.shown?.ply ?? null}
            onPick={table.browse.goTo}
          />
        )}
        {question || choice || (
          <PlaySlot
            mode="training"
            view={view}
            move={move}
            playerColor={match.playerColor}
            onRetry={() => match.retry()}
            onSeeResult={() => navigate('/result')}
            onNewGame={onNewGame}
            idle={actions}
          />
        )}
      </div>
    </main>
  );
}
