import { useMemo, useState, type ReactNode } from 'react';
import { MOVE_LABELS } from '../../../coach/moves';
import { momentsText, type ReviewView } from '../../../coach/review';
import { chancesOf, closingTalk, openingTalk, turningPoint } from '../../../coach/talk/gameTalk';
import type { Say, TalkGame } from '../../../coach/talk/game';
import { moveAt, talkAbout } from '../../../coach/talk/moveTalk';
import {
  askAbout,
  INTENT_TEXT,
  INTENTS,
  reply,
  type Intent,
  type ReviewAnswer,
} from '../../../coach/talk/question';
import type { GameRecord } from '../../../data/records';
import { Game } from '../../../engine/game';
import type { PositionLines } from '../../../engine/stockfish/lines';
import type { BoardProps } from '../../board/Board';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { MoveBadge } from '../../components/MoveBadge';
import { counter } from '../../format';
import { ReviewFrame } from '../ReviewFrame';
import { ReviewTable } from '../ReviewTable';
import { ChanceChart } from './ChanceChart';
import { TalkHead } from './TalkHead';
import { TalkStrip } from './TalkStrip';
import { TalkTry } from './TalkTry';
import { useTalk, type Stop } from './useTalk';
import './talk.css';

interface TalkViewProps {
  game: TalkGame;
  record: GameRecord;
  probe: (fen: string) => Promise<PositionLines | null>;
  onAnswer: (answer: ReviewAnswer) => void;
  /** «خروج» */
  onExit: () => void;
  /** «خلصنا» بعد الختام */
  onDone: () => void;
}

/** النقلة التي على الرقعة وفي الجدول. الافتتاح يعرض مكان الانقلاب، والختام الموقف الأخير. */
function shownPly(game: TalkGame, stop: Stop): number {
  if (typeof stop === 'number') return stop;
  return (stop === 'start' ? turningPoint(game) : null) ?? game.review.moves.length - 1;
}

/** «ناقشني»: المدرب يراجع المباراة معك نقلة نقلة. */
export function TalkView(props: TalkViewProps) {
  const { game, record, onExit } = props;
  const { review } = game;
  const talk = useTalk(game);
  const { view, stop, stops, index } = talk;
  const views: [ReviewView, string][] = [
    ['key', momentsText(review.moments.length)],
    ['all', `كل النقلات ${Math.ceil(review.moves.length / 2)}`],
  ];
  const tabs = (
    <div className="segments" role="group" aria-label="أي نقلات تشوف">
      {views
        .filter(([name]) => name === 'all' || review.moments.length > 0)
        .map(([name, text]) => (
          <button
            key={name}
            type="button"
            aria-pressed={view === name}
            onClick={() => talk.changeView(name)}
          >
            {text}
          </button>
        ))}
    </div>
  );

  const chances = useMemo(() => chancesOf(game), [game]);
  const dots = useMemo(
    () =>
      review.moves.flatMap(({ label }, ply) =>
        talk.isMistakeOfMine(ply) ? [{ at: ply + 1, label }] : [],
      ),
    [review],
  );
  const last = review.moves.length - 1;
  const at = typeof stop === 'number' ? stop + 1 : stop === 'start' ? 0 : last + 1;
  const current = review.moves[shownPly(game, stop)];
  const map = (
    <>
      <ChanceChart chances={chances} dots={dots} at={at} onPick={talk.pick} />
      <TalkStrip game={game} stops={stops} current={stop} onSelect={talk.select} />
      {current && <ReviewTable game={review.moves} current={current} />}
    </>
  );
  return (
    <ReviewFrame tabs={tabs} onExit={onExit}>
      {/* مكان جديد يبدأ من أوله: السؤال أو أول جملة */}
      <StopView
        key={`${record.id}-${view}-${stop}`}
        {...props}
        stop={stop}
        variant={typeof stop === 'number' && view === 'all' ? moveAt(game, stop).n : index}
        asks={view === 'key' && typeof stop === 'number' && talk.isMistakeOfMine(stop)}
        next={talk.next}
        onNext={(next) => talk.select(next)}
        map={map}
      />
    </ReviewFrame>
  );
}

interface StopViewProps extends TalkViewProps {
  stop: Stop;
  variant: number;
  /** لحظة فيها خطأ لك: يسأل قبل أن يكشف */
  asks: boolean;
  next: Stop | null;
  onNext: (next: Stop) => void;
  /** الرسم وشريط اللحظات والجدول */
  map: ReactNode;
}

type Phase = 'ask' | 'reply' | 'try' | 'explain';

function StopView(props: StopViewProps) {
  const { game, record, stop, variant, asks, next, onNext, onAnswer, onDone, probe, map } = props;
  const answers = record.answers ?? [];
  const move = typeof stop === 'number' ? moveAt(game, stop) : null;
  const known = move && answers.find(({ n }) => n === move.n);
  const [phase, setPhase] = useState<Phase>(asks && !known ? 'ask' : 'explain');
  const [intent, setIntent] = useState<Intent>('unsure');
  const [index, setIndex] = useState(0);
  const [showBest, setShowBest] = useState(false);

  const sayings = useMemo((): Say[] => {
    if (stop === 'start') return record.outcome ? openingTalk(game, record.outcome) : [];
    if (stop === 'end') return closingTalk(game, answers);
    if (phase === 'ask') return [askAbout(game, variant)];
    if (phase === 'reply') return reply(game, stop, intent, variant);
    return talkAbout(game, stop, variant);
  }, [game, stop, phase, intent, variant, answers.length]);
  const current = sayings[index] ?? sayings[0];
  const isLast = index >= sayings.length - 1;

  const explain = () => {
    setPhase('explain');
    setIndex(0);
  };
  const answer = (chosen: Intent) => {
    if (move) onAnswer({ n: move.n, intent: chosen });
    setIntent(chosen);
    setIndex(0);
    setPhase(chosen === 'skip' ? 'explain' : 'reply');
  };

  if (phase === 'try' && typeof stop === 'number') {
    return (
      <TalkTry game={game} ply={stop} variant={variant} probe={probe} map={map} onDone={explain} />
    );
  }

  const isMine = move?.side === game.player;
  const title = move ? (
    <>
      <MoveBadge label={move.label} size="chip" />
      <span className={`label-text--${move.label}`}>{MOVE_LABELS[move.label]}</span>
      <span className="talk-move">
        {isMine ? 'نقلتك' : 'نقلتي'} {move.n}: <bdi dir="ltr">{move.san}</bdi>
      </span>
    </>
  ) : stop === 'start' ? (
    'نظرة على المباراة'
  ) : (
    'الختام'
  );

  const board = (): BoardProps => {
    if (typeof stop !== 'number' || !move) {
      const seen = moveAt(game, shownPly(game, stop));
      return { fen: seen.fenAfter, last: [seen.uci.slice(0, 2), seen.uci.slice(2, 4)] };
    }
    const squares = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];
    if (!showBest) return { fen: move.fenAfter, last: squares(move.uci), focus: current?.focus ?? [] };
    const best = new Game([move.bestUci], move.fenBefore).position;
    const [from, to] = squares(move.bestUci);
    const slide = { key: `best-${move.bestUci}`, steps: best.lastSteps };
    return { fen: best.fen, last: [from, to], slide };
  };

  return (
    <>
      <TalkHead
        coachId={game.coachId}
        title={title}
        count={sayings.length > 1 ? counter(index + 1, sayings.length) : undefined}
        onBack={index > 0 ? () => setIndex(index - 1) : undefined}
        text={current?.text ?? ''}
      />
      <GameBoard {...board()} flipped={game.player === 'b'} />
      {map}
      {phase === 'ask' ? (
        <div className="page-end talk-answers" role="group" aria-label="وش كان في بالك؟">
          {INTENTS.map((one) => (
            <Button key={one} className={`talk-answer--${one}`} onClick={() => answer(one)}>
              {INTENT_TEXT[one]}
            </Button>
          ))}
        </div>
      ) : (
        <div className="page-end talk-actions">
          <Button
            look={isLast ? 'surface' : 'primary'}
            // آخر جملة: ما بقى شرح. بعد جوابك يبقى الشرح كله، فيفتحه
            disabled={isLast && phase !== 'reply'}
            onClick={() => (isLast ? explain() : setIndex(index + 1))}
          >
            اشرح
          </Button>
          {move && (
            <Button
              aria-pressed={showBest}
              disabled={move.uci === move.bestUci}
              onClick={() => {
                if (phase === 'reply') explain();
                setShowBest(!showBest);
              }}
            >
              الأفضل
            </Button>
          )}
          {phase === 'reply' ? (
            <Button look={isLast ? 'primary' : 'surface'} onClick={() => setPhase('try')}>
              جرّبها بنفسك
            </Button>
          ) : (
            <Button
              look={isLast ? 'primary' : 'surface'}
              onClick={() => (next === null ? onDone() : onNext(next))}
            >
              {next === null ? 'خلصنا' : 'التالي'}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
