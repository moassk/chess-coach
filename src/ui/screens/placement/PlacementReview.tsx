import { useEffect, useMemo, useState } from 'react';
import { answerOf, type PlacementItem } from '../../../coach/placement/item';
import { explainItem, VERDICT_TEXT, verdictOf } from '../../../coach/placement/explain';
import { COACHES } from '../../../coach/coaches';
import type { PlacementRecord } from '../../../data/records';
import { Game } from '../../../engine/game';
import { Scene } from '../../../engine/scene';
import type { PositionLines } from '../../../engine/stockfish/lines';
import { useAnalyses } from '../../analyses';
import type { BoardArrow } from '../../board/Board';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { CloseButton, TopBar } from '../../components/TopBar';
import { counter } from '../../format';
import { navigate, setQuery, useQuery } from '../../router';
import { usePlacementBank } from './PlacementPosition';

/** مواقف الاختبار بعد نهايته: جوابك والأفضل على الرقعة، وشرح المدرب. */
export function PlacementReview({ record }: { record: PlacementRecord }) {
  const bank = usePlacementBank();
  const asked = Number(useQuery().get('at') ?? 0);
  const items = useMemo(
    () => record.items.flatMap((id) => bank?.find((item) => item.id === id) ?? []),
    [bank, record],
  );
  const at = Math.min(Math.max(0, asked), items.length - 1);
  const item = items[at];
  if (!item) return null;
  const select = (next: number) =>
    setQuery({ result: record.id, review: '1', at: String(next) });
  return (
    <main className="fit">
      <div className="fit-body placement placement--review">
        <TopBar
          title="مواقف الاختبار"
          start={
            <CloseButton label="رجوع" onClick={() => navigate(`/test?result=${record.id}`)} />
          }
          end={<span className="placement-count">{counter(at + 1, items.length)}</span>}
        />
        <Reviewed
          key={item.id}
          item={item}
          answer={record.answers[at] ?? null}
          coachId={record.game.coachId}
        />
        <div className="page-end placement-review-actions">
          {at < items.length - 1 ? (
            <Button look="primary" onClick={() => select(at + 1)}>
              التالي
            </Button>
          ) : (
            <Button look="primary" onClick={() => navigate(`/test?result=${record.id}`)}>
              خلصنا
            </Button>
          )}
          <Button disabled={at === 0} onClick={() => select(at - 1)}>
            السابق
          </Button>
        </div>
      </div>
    </main>
  );
}

interface ReviewedProps {
  item: PlacementItem;
  answer: string | null;
  coachId: PlacementRecord['game']['coachId'];
}

function Reviewed({ item, answer, coachId }: ReviewedProps) {
  const analyses = useAnalyses();
  const verdict = verdictOf(item, answer);
  // الموقف بعد جوابك، حتى يعرف المدرب سبب ضعفه. بدونه يكفي الأفضل وفائدته
  const [after, setAfter] = useState<PositionLines | null>(null);
  useEffect(() => {
    let isCurrent = true;
    const next = answer !== null && verdict === 'wrong' ? new Scene(item.fen).after(answer) : null;
    if (next) {
      void analyses.probe(next.fen).then((lines) => {
        if (isCurrent) setAfter(lines);
      });
    }
    return () => {
      isCurrent = false;
    };
  }, [analyses, item, answer, verdict]);
  const says = useMemo(() => explainItem(item, answer, after), [item, answer, after]);
  const { turn, checkedKing } = useMemo(() => new Game([], item.fen).position, [item]);
  const best = answerOf(item);
  const arrow = (uci: string, kind: BoardArrow['kind']): BoardArrow => ({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    kind,
  });
  return (
    <>
      <section className="placement-verdict" aria-live="polite">
        <Avatar coach={COACHES[coachId]} size="small" />
        <div>
          <h2 className={`placement-verdict--${verdict}`}>{VERDICT_TEXT[verdict]}</h2>
          {says.map(({ text }) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      </section>
      <GameBoard
        fen={item.fen}
        check={checkedKing}
        last={[item.last.slice(0, 2), item.last.slice(2, 4)]}
        focus={says[0]?.focus ?? []}
        arrows={[...(verdict === 'wrong' && answer ? [arrow(answer, 'played')] : []), arrow(best, 'best')]}
        flipped={turn === 'b'}
      />
    </>
  );
}
