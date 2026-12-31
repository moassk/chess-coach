import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MOVE_LABELS } from '../../../coach/moves';
import { isMistake } from '../../../coach/gameReview';
import { reviewOpening } from '../../../coach/openings/review';
import type { GamePlan } from '../../../coach/plan/review';
import { closingTalk, openingTalk } from '../../../coach/talk/gameTalk';
import type { Say } from '../../../coach/talk/game';
import { bestTalk, moveAt, playedTalk, secondBest } from '../../../coach/talk/moveTalk';
import {
  askAbout,
  INTENT_TEXT,
  INTENTS,
  realAnswers,
  reply,
  type Intent,
} from '../../../coach/talk/question';
import { showSteps, type TalkSide } from '../../../coach/talk/showMe';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { MoveBadge } from '../../components/MoveBadge';
import { MoveButtons, type Moves } from '../../components/MoveButtons';
import { counter } from '../../format';
import { navigate } from '../../router';
import { CopyFacts } from './CopyFacts';
import { TalkHead } from './TalkHead';
import { Chance, EvalBar, ShowSteps, TalkCards, TalkSides } from './TalkParts';
import { TalkText, useTalkPages } from './TalkText';
import { TalkTry } from './TalkTry';
import type { TalkViewProps } from './TalkView';
import { boardFor, chanceFor } from './talkBoard';
import { TRIAL_TITLE, trialBoard, TrialActions, TrialTools } from './TrialParts';
import { useShow } from './useShow';
import { shownPly, type Stop } from './useTalk';
import { useTrial } from './useTrial';

interface StopViewProps extends TalkViewProps {
  stop: Stop;
  /** خطة نهاية الافتتاح، إذا كان هذا مكانها */
  plan: GamePlan | null;
  variant: number;
  /** لحظة فيها خطأ لك: يسأل قبل أن يكشف */
  asks: boolean;
  /** «تخطّى»: لا يسأل عنها ثانية في هذه الزيارة */
  onSkip: () => void;
  moves: Moves;
  /** الرسم وشريط اللحظات والجدول */
  map: ReactNode;
  /** مكان «نسخ بطاقة الحقائق» في سطر العنوان. null: الشاشة ليست واسعة */
  headerSlot: HTMLElement | null;
}

/**
 * ask: السؤال، ولا شيء ينكشف. reply: رده على جوابك، والأفضل ما زال مخفيًا لأنك قد تجرّب.
 * try: «جرّبها بنفسك». explain: الشرح، بجهتيه وأسهمه.
 */
type Phase = 'ask' | 'reply' | 'try' | 'explain';

/** مكان واحد في المراجعة. الرقعة والأسهم والكلام من حالة واحدة، فلا يبقى كلام نقلة فوق رقعة ثانية. */
export function StopView(props: StopViewProps) {
  const { game, record, stop, plan, variant, asks, moves, onAnswer, onSkip, onDone, probe, map, headerSlot } = props;
  const answers = realAnswers(record.answers);
  const move = typeof stop === 'number' ? moveAt(game, stop) : null;
  const known = move && answers.find(({ n }) => n === move.n);
  const [phase, setPhase] = useState<Phase>(asks && !known ? 'ask' : 'explain');
  const [intent, setIntent] = useState<Intent>('unsure');
  const [side, setSide] = useState<TalkSide>('played');
  const steps = useMemo(
    () => (typeof stop === 'number' ? showSteps(game, stop, side) : []),
    [game, stop, side],
  );
  const show = useShow(steps.length);
  const step = show.at === null ? null : (steps[show.at] ?? null);

  // نقلات الموقف المعروض من أول المباراة: منه تبدأ التجربة
  const shown = useMemo(() => {
    const ply = shownPly(game, stop);
    const real = game.review.moves.slice(0, ply + 1).map(({ uci }) => uci);
    const { bestUci } = moveAt(game, ply);
    const walked = show.at === null ? [] : steps.slice(0, show.at + 1).map(({ uci }) => uci);
    if (side === 'played') return [...real, ...walked];
    return [...real.slice(0, -1), ...(walked.length > 0 ? walked : [bestUci])];
  }, [game, stop, side, steps, show.at]);
  const trial = useTrial(game, shown, side === 'played' && show.at === null, probe);
  const tested = trial.state;

  const opening = useMemo(() => reviewOpening(record.moves, game.player), [record.id, game.player]);
  const says = useMemo((): Say[] => {
    if (tested) return tested.says;
    if (step) return [{ text: step.text, focus: [] }];
    if (stop === 'start') return record.outcome ? [...openingTalk(game, record.outcome), ...(opening?.says ?? [])] : [];
    if (stop === 'end') return closingTalk(game, answers, record.times);
    if (phase === 'ask') return [askAbout(game, variant)];
    if (phase === 'reply') return reply(game, stop, intent, variant);
    if (side === 'best') return bestTalk(game, stop, variant);
    return [...(plan?.says ?? []), ...playedTalk(game, stop, variant)];
  }, [game, stop, phase, intent, side, step, variant, answers.length, tested, plan, opening]);
  const pages = useTalkPages(says, phase !== 'try');

  const explain = (next: TalkSide = 'played') => {
    setPhase('explain');
    setSide(next);
  };
  const answer = (chosen: Intent) => {
    setIntent(chosen);
    setPhase(chosen === 'skip' ? 'explain' : 'reply');
    if (chosen === 'skip') onSkip();
    else if (move) onAnswer({ n: move.n, intent: chosen });
  };

  if (phase === 'try' && typeof stop === 'number') {
    return (
      <TalkTry
        game={game}
        ply={stop}
        variant={variant}
        probe={probe}
        map={map}
        onDone={() => explain()}
        onContinue={(uci) => {
          explain();
          trial.open([...shown.slice(0, stop), uci]);
        }}
      />
    );
  }

  const isMine = move?.side === game.player;
  const isBest = side === 'best' && phase === 'explain';
  const label = isBest ? 'best' : move?.label;
  const title = tested ? (
    TRIAL_TITLE
  ) : move && label ? (
    <>
      <MoveBadge label={label} size="chip" />
      <span className={`label-text--${label}`}>{isBest ? 'الأفضل' : MOVE_LABELS[label]}</span>
      <span className="talk-move">
        {isMine ? 'نقلة' : 'نقلتي'} {move.n}
      </span>
    </>
  ) : stop === 'start' ? (
    'نظرة على المباراة'
  ) : (
    'الختام'
  );
  const yourChance = (chance: number) => (isMine ? chance : 100 - chance);
  const aside = tested
    ? tested.before !== null && <Chance before={tested.before} after={tested.isBusy ? 'wait' : tested.now} />
    : step
    ? counter((show.at ?? 0) + 1, steps.length)
    : move && (
        <Chance
          before={yourChance(move.chanceBefore)}
          after={isBest ? null : yourChance(move.chanceAfter)}
        />
      );

  const isOpen = phase === 'explain';
  const differs = move !== null && move.uci !== move.bestUci;
  const talked = pages.shown.flatMap(({ focus }) => focus);
  const position = boardFor(game, stop, {
    side,
    step: step && { ...step, key: `show-${side}-${show.at}` },
    showBest: isOpen,
    focus: phase === 'ask' ? [] : talked,
  });
  const board = () => {
    if (tested) return trialBoard(trial, tested, talked);
    // قبل جوابك لا تتحرك القطع: أقوى رد يكشف الجواب
    if (phase === 'ask') return position;
    const { input, selected, targets } = trial.move.board;
    if (trial.move.pending) return trial.move.board;
    const pause = () => show.at !== null && show.pick(show.at);
    return {
      ...position,
      selected,
      targets,
      input: input && {
        ...input,
        onTap: (square: string) => {
          pause();
          input.onTap(square);
        },
        onGrab: (square: string) => {
          pause();
          input.onGrab(square);
        },
      },
    };
  };
  const canTry = move !== null && isMine && differs && isMistake(move);

  const buttons = () => {
    if (tested || trial.move.pending) return <TrialActions trial={trial} state={tested} />;
    if (phase === 'ask') {
      return (
        <div className="page-end talk-answers" role="group" aria-label="وش كان في بالك؟">
          {INTENTS.map((one) => (
            <Button key={one} className={`talk-answer--${one}`} onClick={() => answer(one)}>
              {INTENT_TEXT[one]}
            </Button>
          ))}
        </div>
      );
    }
    if (step) {
      return (
        <div className="page-end talk-actions talk-actions--show">
          <Button onClick={show.open}>أعدها</Button>
          <Button look="primary" onClick={show.close}>
            ارجع للشرح
          </Button>
        </div>
      );
    }
    const next = (
      <Button look={canTry ? 'surface' : 'primary'} onClick={() => (moves.next ?? onDone)()}>
        {moves.next ? 'التالي' : 'خلصنا'}
      </Button>
    );
    return (
      <div className={`page-end talk-actions ${canTry ? 'talk-actions--try' : ''}`}>
        <MoveButtons {...moves} />
        <Button className="talk-previous" disabled={!moves.previous} onClick={() => moves.previous?.()}>
          السابق
        </Button>
        {canTry && (
          <Button look="primary" onClick={() => setPhase('try')}>
            جرّبها بنفسك
          </Button>
        )}
        {next}
      </div>
    );
  };

  return (
    <>
      <TalkHead coachId={game.coachId} title={title} aside={aside}>
        <TalkText pages={pages} />
      </TalkHead>
      <GameBoard {...board()} flipped={game.player === 'b'} />
      <EvalBar
        chance={tested ? (tested.now ?? tested.before ?? 50) : chanceFor(game, shownPly(game, stop), side)}
        color={game.player}
      />
      {move && !tested && (
        <TalkCards
          played={move}
          best={isOpen && differs ? { san: move.bestSan, uci: move.bestUci } : null}
          second={isOpen ? secondBest(game, stop as number) : null}
        />
      )}
      {map}
      {tested ? (
        <TrialTools trial={trial} state={tested} player={game.player} />
      ) : step ? (
        <ShowSteps steps={steps} at={show.at ?? 0} onPick={show.pick} />
      ) : !move ? (
        stop === 'start' &&
        opening && (
          <div className="talk-tools">
            <Button className="talk-show" onClick={() => navigate(`/openings/learn?line=${opening.line}`)}>راجع الافتتاحية</Button>
          </div>
        )
      ) : (
        phase !== 'ask' && (
          <TalkSides
            side={differs ? side : null}
            onSide={explain}
            onShow={
              steps.length === 0
                ? null
                : () => {
                    setPhase('explain');
                    show.open();
                  }
            }
          />
        )
      )}
      {buttons()}
      {headerSlot &&
        (move || tested) &&
        createPortal(
          <CopyFacts game={game} ply={shownPly(game, stop)} tested={tested} probe={probe} isLocked={phase === 'ask'} />,
          headerSlot,
        )}
    </>
  );
}
