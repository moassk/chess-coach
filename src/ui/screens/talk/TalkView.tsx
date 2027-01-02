import { useEffect, useMemo, useState } from 'react';
import { COACHES } from '../../../coach/coaches';
import { momentsText, type ReviewView } from '../../../coach/review';
import { chancesOf } from '../../../coach/talk/gameTalk';
import type { TalkGame } from '../../../coach/talk/game';
import type { ReviewAnswer } from '../../../coach/talk/question';
import { moveAt } from '../../../coach/talk/moveTalk';
import type { GameRecord } from '../../../data/records';
import type { PositionLines, SearchLimit } from '../../../engine/stockfish/lines';
import { moveNames } from '../../components/MovesTable';
import { ReviewFrame } from '../ReviewFrame';
import { ReviewTable } from '../ReviewTable';
import { ChanceChart } from './ChanceChart';
import { StopView } from './StopView';
import { useGamePlan } from './useGamePlan';
import { TalkStrip } from './TalkStrip';
import { shownPly, useTalk } from './useTalk';
import { useWide } from '../../useWide';
import './talk.css';
import './talk-tools.css';

export interface TalkViewProps {
  game: TalkGame;
  record: GameRecord;
  /** بلا limit: حد التحليل نفسه */
  probe: (fen: string, limit?: SearchLimit) => Promise<PositionLines | null>;
  onAnswer: (answer: ReviewAnswer) => void;
  /** «خروج» */
  onExit: () => void;
  /** «خلصنا» بعد الختام */
  onDone: () => void;
}

/** «ناقشني»: المدرب يراجع المباراة معك نقلة نقلة. */
export function TalkView(props: TalkViewProps) {
  const { game, record, onExit } = props;
  const { review } = game;
  const plan = useGamePlan(record, props.probe);
  const planAt = plan && plan.ply - 1;
  const talk = useTalk(game, planAt);
  const { view, stop, stops, index } = talk;
  // «تخطّى» لهذه الزيارة وحدها
  const [skipped, setSkipped] = useState<readonly number[]>([]);
  const views: [ReviewView, string][] = [
    ['key', momentsText(review.moments.length)],
    ['all', `كل النقلات ${Math.ceil(review.moves.length / 2)}`],
  ];
  // «نسخ بطاقة الحقائق» في سطر العنوان، وحالته من المكان المعروض. تحت العرض الواسع لا مكان له أصلًا
  const isWide = useWide();
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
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

  const go = (to: (typeof stops)[number] | null | undefined) =>
    to === null || to === undefined || to === stop ? null : () => talk.select(to);
  const moves = {
    first: go(stops[0]),
    previous: go(talk.previous),
    next: go(talk.next),
    last: go(stops[stops.length - 1]),
  };

  // يسار التالي ويمين السابق، مثل اتجاه الأزرار. الرسم له أسهمه وهو مركّز عليه
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const step = { ArrowLeft: moves.next, ArrowRight: moves.previous }[event.key];
      if (!step) return;
      event.preventDefault();
      step();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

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
      <TalkStrip game={game} stops={stops} current={stop} planAt={planAt} onSelect={talk.select} />
      {current && (
        <ReviewTable
          game={review.moves}
          current={current}
          {...moveNames(game.player, COACHES[game.coachId].name)}
          onPick={(ply) => talk.pick(ply + 1)}
        />
      )}
    </>
  );
  return (
    <ReviewFrame
      tabs={
        <>
          {isWide && <span ref={setHeaderSlot} />}
          {tabs}
        </>
      }
      onExit={onExit}
    >
      {/* مكان جديد يبدأ من أوله: السؤال أو أول جملة */}
      <StopView
        key={`${record.id}-${view}-${stop}`}
        {...props}
        stop={stop}
        plan={stop === planAt ? plan : null}
        variant={typeof stop === 'number' && view === 'all' ? moveAt(game, stop).n : index}
        asks={view === 'key' && typeof stop === 'number' && talk.isMistakeOfMine(stop) && !skipped.includes(stop)}
        onSkip={() => typeof stop === 'number' && setSkipped([...skipped, stop])}
        moves={moves}
        map={map}
        headerSlot={headerSlot}
      />
    </ReviewFrame>
  );
}
