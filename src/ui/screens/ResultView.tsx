import { useState, type ReactNode } from 'react';
import type { Coach } from '../../coach/coaches';
import type { GameReview } from '../../coach/gameReview';
import type { Side } from '../../coach/moves';
import { otherColor } from '../../engine/game';
import { Button } from '../components/Button';
import { SaveWarning } from '../components/SaveWarning';
import { navigate } from '../router';
import { ResultHeader } from './ResultHeader';
import { ResultTable } from './ResultTable';
import { useCopyGame } from './useCopyGame';
import './result.css';

interface ResultViewProps {
  title: string;
  /** عدد النقلات والوضع */
  note: string;
  /** المصنفة فقط: نقاطك بعدها وكم تغيّرت */
  points?: string | undefined;
  /** أول 10 مصنفات: سطر صغير تحت النقاط */
  unsettled?: string | null | undefined;
  pgn: string;
  coach: Coach;
  /** قوة الخصم في المباراة. مباراة المثال بلا قوة */
  strength?: number;
  player: Side;
  /** null إلى أن يكتمل التحليل، ومكان الجدول يعرض waiting */
  review: GameReview | null;
  waiting?: ReactNode;
  /** الموقف الأخير، على الكمبيوتر فقط */
  board: ReactNode;
  reviewPath: string;
  onNewGame: () => void;
  /** «صار عندك 3 تمارين جديدة من هذي المباراة». null: لا جديد، أو لم يكتمل التحليل */
  drills?: string | null;
  /** ناقصة في الوضع نفسه: «لعبة جديدة» تسأل عنها أولًا */
  unfinished?: { note: string; onContinue: () => void } | undefined;
  /** «خروج». بدونه للرئيسية */
  onExit?: () => void;
}

/** شاشة النهاية كما في الصورتين 04 و13، للمباراة الحقيقية ومباراة المثال. */
export function ResultView(props: ResultViewProps) {
  const { title, note, points, unsettled, pgn, coach, strength, player, review, waiting, board, reviewPath, onNewGame } = props;
  const { onExit = () => navigate('/'), unfinished, drills } = props;
  const [isAsking, setAsking] = useState(false);
  const asked = isAsking ? unfinished : undefined;
  const { copy, text } = useCopyGame(pgn);
  return (
    <main
      className={`page result ${points ? 'result--rated' : ''} ${unsettled ? 'result--unsettled' : ''}`}
    >
      <ResultHeader
        title={title}
        note={note}
        points={points}
        unsettled={unsettled}
        copy={copy}
        copyText={text}
        onExit={onExit}
      />
      <div className="result-main">
        {review ? (
          <ResultTable
            mine={review.summary[player]}
            theirs={review.summary[otherColor(player)]}
            opponent={coach}
            strength={strength}
          />
        ) : (
          waiting
        )}
      </div>
      <div className="result-board">{board}</div>
      {asked ? (
        <p className="result-lesson" role="status">
          <strong>عندك مباراة ناقصة</strong> {asked.note}. الجديدة تنهيها بلا نتيجة.
        </p>
      ) : (
        review?.lesson && (
          <p className="result-lesson">
            <strong>درسك:</strong> {review.lesson}
          </p>
        )
      )}
      {drills && !asked && <p className="result-drills">{drills}</p>}
      <SaveWarning />
      <div className="page-end result-actions">
        {asked ? (
          <>
            <Button look="primary" onClick={asked.onContinue}>
              كمّلها
            </Button>
            <Button onClick={onNewGame}>ابدأ جديدة</Button>
          </>
        ) : (
          <>
            <Button
              look="primary"
              // مباراة انتهت قبل أول نقلة لك لا يوجد فيها ما يُراجع
              disabled={!review || review.mine.length === 0}
              onClick={() => navigate(reviewPath)}
            >
              حلّل المباراة
            </Button>
            <Button onClick={() => (unfinished ? setAsking(true) : onNewGame())}>لعبة جديدة</Button>
          </>
        )}
        <Button className="result-copy-desktop" onClick={copy} aria-live="polite">
          {text}
        </Button>
      </div>
    </main>
  );
}
