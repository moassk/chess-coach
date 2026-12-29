import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { moveAt } from '../../../coach/talk/moveTalk';
import { commentOnTry, tryPrompt, type TryComment } from '../../../coach/talk/question';
import type { TalkGame } from '../../../coach/talk/game';
import { Game } from '../../../engine/game';
import type { PositionLines } from '../../../engine/stockfish/lines';
import { Button } from '../../components/Button';
import { GameBoard } from '../../components/GameBoard';
import { PromotionChoices } from '../../play/PlaySlot';
import { usePlayerMove } from '../../play/usePlayerMove';
import { TalkHead } from './TalkHead';

/** تبقى المحاولة الغلط ظاهرة لحظة، ثم ترجع. */
const SHOW_WRONG_MS = 900;
/** إذا تأخر المحرك نحكم من التحليل المحفوظ وحده. */
const ENGINE_WAIT_MS = 2000;

interface TalkTryProps {
  game: TalkGame;
  ply: number;
  variant: number;
  /** تحليل موقف واحد. null: المحرك لا يجيب */
  probe: (fen: string) => Promise<PositionLines | null>;
  /** الرسم والشريط والجدول، في مكانها نفسه */
  map: ReactNode;
  onDone: () => void;
  /** «كمّل التجربة» بعد أن تصيب: من الموقف بعد نقلتك هذه */
  onContinue: (uci: string) => void;
}

/** «ورّني وش تلعب بدالها»: موقفك قبل النقلة، والمدرب يعلّق على كل محاولة. لا يلمس المباراة المحفوظة. */
export function TalkTry({ game, ply, variant, probe, map, onDone, onContinue }: TalkTryProps) {
  const { fenBefore } = moveAt(game, ply);
  const [played, setPlayed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [comment, setComment] = useState<TryComment | null>(null);
  const start = useMemo(() => new Game([], fenBefore), [fenBefore]);
  const position = useMemo(
    () => (played ? new Game([played], fenBefore).position : start.position),
    [played, fenBefore, start],
  );
  const solved = comment !== null && comment.verdict !== 'wrong';

  useEffect(() => {
    if (!played) return;
    let isCurrent = true;
    const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), ENGINE_WAIT_MS));
    void Promise.race([probe(new Game([played], fenBefore).position.fen), late]).then((after) => {
      if (isCurrent) setComment(commentOnTry(game, ply, played, after, variant + tries));
    });
    return () => {
      isCurrent = false;
    };
  }, [played]);

  // الغلط يرجع لمكانه، والتعليق يبقى إلى المحاولة الثانية
  useEffect(() => {
    if (!played || !comment || solved) return;
    const timer = setTimeout(() => setPlayed(null), SHOW_WRONG_MS);
    return () => clearTimeout(timer);
  }, [played, comment, solved]);

  const playable = {
    playerColor: game.player,
    preview: (from: string, to: string) => start.preview(from, to),
    play: (uci: string) => {
      setComment(null);
      setTries(tries + 1);
      setPlayed(uci);
    },
  };
  // بدون تأكيد: لا شيء يضيع هنا. ولا نقلة ثانية قبل أن يعلّق على الأولى
  const outcome = played ? { winner: null, reason: 'resignation' as const } : null;
  const move = usePlayerMove(playable, { position, outcome }, false);
  const text = comment?.say.text ?? (played ? 'لحظة، أشوفها.' : tryPrompt(game, variant).text);

  return (
    <>
      <TalkHead
        coachId={game.coachId}
        title={<span className={solved ? 'label-text--best' : ''}>جرّبها بنفسك</span>}
      >
        <div className="talk-text">
          <p>{text}</p>
        </div>
      </TalkHead>
      <GameBoard {...move.board} flipped={game.player === 'b'} />
      {map}
      {move.pending?.promotion ? (
        <PromotionChoices move={move} color={game.player} />
      ) : (
        <div className={`page-end talk-actions ${solved ? '' : 'talk-actions--one'}`}>
          {solved && played && <Button onClick={() => onContinue(played)}>كمّل التجربة</Button>}
          <Button look={solved ? 'primary' : 'surface'} onClick={onDone}>
            {solved ? 'كمّل الشرح' : 'اشرحها لي'}
          </Button>
        </div>
      )}
    </>
  );
}
