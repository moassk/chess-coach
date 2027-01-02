import { useState } from 'react';
import { COACHES, TRAINING_COACH } from '../../../coach/coaches';
import { dayOf } from '../../../coach/drills/schedule';
import { OPENINGS, type Opening } from '../../../coach/openings/book';
import { LESSON_WORDS, lineMoves } from '../../../coach/openings/lesson';
import { lineById, openingById } from '../../../coach/openings/lines';
import { pickLine, type LinePick } from '../../../coach/openings/progress';
import { pairMoves } from '../../../engine/moveList';
import { practiceKey } from '../../../data/records';
import { Avatar } from '../../components/Avatar';
import { Button, SmallButton } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { RecentMoves } from '../../components/RecentMoves';
import { CloseButton, TopBar } from '../../components/TopBar';
import { useLocalData, useSavedData } from '../../data';
import { useMatchStore } from '../../play/MatchProvider';
import { PromotionChoices } from '../../play/PlaySlot';
import { navigate, useQuery } from '../../router';
import { useAppState } from '../../state';
import { unfinishedNote } from '../../unfinishedNote';
import { useLesson } from './useLesson';
import '../play.css';
import '../training.css';
import './opening-learn.css';

interface Lesson extends LinePick {
  opening: Opening;
}

/** تعلّم خط واحد على الرقعة: ?line= خط بعينه، أو ?opening= والمدرب يختار الخط. */
export function OpeningLearnScreen() {
  const data = useLocalData();
  const query = useQuery();
  const first = (): Lesson => {
    const { practice } = data.snapshot;
    const asked = lineById(query.get('line'));
    if (asked) return { ...asked, mode: practice.has(practiceKey('opening', asked.line.id)) ? 'recall' : 'learn' };
    const opening = openingById(query.get('opening')) ?? (OPENINGS[0] as Opening);
    return { opening, ...pickLine(opening, practice, dayOf(new Date())) };
  };
  const [{ lesson, count }, setLesson] = useState(() => ({ lesson: first(), count: 0 }));
  const start = (next: LinePick) => setLesson({ lesson: { opening: lesson.opening, line: next.line, mode: next.mode }, count: count + 1 });
  return (
    <LiveLesson
      key={count}
      lesson={lesson}
      onAgain={() => start({ line: lesson.line, mode: 'recall' })}
      onOther={() => start(pickLine(lesson.opening, data.snapshot.practice, dayOf(new Date()), { skip: lesson.line.id }))}
    />
  );
}

interface LiveLessonProps {
  lesson: Lesson;
  /** الخط نفسه من الذاكرة */
  onAgain: () => void;
  onOther: () => void;
}

function LiveLesson({ lesson, onAgain, onOther }: LiveLessonProps) {
  const { opening, line, mode } = lesson;
  const { settings, strengthOf } = useAppState();
  const { unfinished } = useSavedData();
  const { store } = useMatchStore();
  const { phase, text, board, move, sans, isShown } = useLesson(opening, lesson, settings.confirmMove);
  const [asking, setAsking] = useState(false);
  const coach = COACHES[TRAINING_COACH];
  const waiting = unfinished.training;

  const playOn = () => {
    store.startNew({
      mode: 'training',
      coachId: TRAINING_COACH,
      strength: strengthOf(TRAINING_COACH).value,
      from: { opening: line.id, moves: lineMoves(opening, line), playerColor: opening.side },
    });
    navigate('/play/training');
  };

  const actions = () => {
    if (move.pending?.promotion) return <PromotionChoices move={move} color={opening.side} />;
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
    if (asking && waiting) {
      return (
        <div className="page-end play-slot play-slot--confirm">
          <Button look="primary" onClick={() => navigate('/play/training')}>
            كمّلها
          </Button>
          <Button onClick={playOn}>ابدأ جديدة</Button>
        </div>
      );
    }
    if (phase !== 'done') return <div className="page-end lesson-wait" aria-hidden="true" />;
    return (
      <div className="page-end play-slot play-slot--confirm">
        <Button look="primary" onClick={() => (waiting ? setAsking(true) : playOn())}>
          كمّل المباراة من هنا
        </Button>
        {mode === 'learn' ? <Button onClick={onAgain}>من ذاكرتك</Button> : <Button onClick={onOther}>خط ثاني</Button>}
      </div>
    );
  };
  const note = asking && waiting ? `${unfinishedNote(waiting)}. الجديدة تنهيها بلا نتيجة.` : isShown ? 'امش مع السهم' : phase === 'done' || mode === 'learn' ? line.name : '';

  return (
    <main className="fit">
      <div className="fit-body play play--training opening-learn">
        <TopBar title={LESSON_WORDS.title(opening)} start={<CloseButton label="خروج" onClick={() => navigate('/openings')} />} />
        <section className="coach-talk">
          <Avatar coach={coach} size="medium" />
          <div className="play-name">
            <span className="play-name-text">{coach.name}</span>
          </div>
          <div className="speech" aria-live="polite">
            <p className="speech-text">{asking && waiting ? 'عندك مباراة تدريب ناقصة. تكمّلها، أو تبدأ من هنا؟' : text}</p>
          </div>
        </section>
        <GameBoard {...board} flipped={opening.side === 'b'} />
        <div className="player-row lesson-row">
          <span className="lesson-note">{note}</span>
          {phase === 'done' && !asking && mode === 'learn' && <SmallButton onClick={onOther}>خط ثاني</SmallButton>}
        </div>
        <RecentMoves moves={sans} />
        <ol className="lesson-moves" aria-label="نقلات الخط">
          {pairMoves(sans).map(({ n, white, black }) => (
            <li key={n}>
              <span>{n}</span>
              <bdi dir="ltr">{white}</bdi>
              <bdi dir="ltr">{black ?? ''}</bdi>
            </li>
          ))}
        </ol>
        {actions()}
      </div>
    </main>
  );
}
