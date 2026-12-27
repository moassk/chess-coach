import { COACHES } from '../../coach/coaches';
import { TRAINING, TRAINING_COACH, type TrainingState } from '../../data/positions';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { GameBoard } from '../components/GameBoard';
import { MovesTable } from '../components/MovesTable';
import { RecentMoves } from '../components/RecentMoves';
import { CloseButton, SettingsButton, TopBar } from '../components/TopBar';
import { navigate, setQuery, useQuery } from '../router';
import { useAppState } from '../state';
import { CoachName, PlayerRow } from './PlayParts';
import { ThinkingSteps } from './ThinkingSteps';
import './play.css';

export function TrainingScreen() {
  const { strengthOf } = useAppState();
  const asked = useQuery().get('state') ?? '';
  const state: TrainingState = asked in TRAINING ? (asked as TrainingState) : 'question';
  const position = TRAINING[state];
  const coach = COACHES[TRAINING_COACH];
  const primary = state === 'think' ? 'think' : 'why';

  return (
    <main className="fit">
      <div className={`fit-body play play--training play--${state}`}>
        <TopBar
          title={position.title}
          start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
          end={<SettingsButton />}
        />
        <section className="coach-talk">
          <Avatar coach={coach} size="medium" />
          <CoachName coach={coach} strength={strengthOf(coach.id).value} />
          <div className="speech" aria-live="polite">
            <p>{position.speech}</p>
            {position.speechMore && <p className="speech-more">{position.speechMore}</p>}
          </div>
        </section>
        <GameBoard fen={position.fen} last={position.last} focus={position.focus ?? []} />
        {position.steps && (
          <ThinkingSteps steps={position.steps} current={position.currentStep ?? 1} />
        )}
        <PlayerRow note={position.hint} />
        {position.moves && (
          <>
            <RecentMoves moves={position.moves} />
            <MovesTable moves={position.moves} />
          </>
        )}
        <div className="page-end play-actions">
          <Button
            look={primary === 'why' ? 'primary' : 'surface'}
            onClick={() => setQuery({ state: 'why' })}
          >
            ليش؟
          </Button>
          <Button
            look={primary === 'think' ? 'primary' : 'surface'}
            onClick={() => setQuery({ state: 'think' })}
          >
            وش أسوي؟
          </Button>
          <Button disabled>تراجع</Button>
        </div>
      </div>
    </main>
  );
}
