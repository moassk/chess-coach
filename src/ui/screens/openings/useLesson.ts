import { useEffect, useMemo, useRef, useState } from 'react';
import type { Opening } from '../../../coach/openings/book';
import { judgeBookMove, LESSON_WORDS, whyWeaker } from '../../../coach/openings/lesson';
import { movesOf } from '../../../coach/openings/lines';
import { afterLesson, returnText, type LinePick } from '../../../coach/openings/progress';
import { dayOf } from '../../../coach/drills/schedule';
import { uciSquares } from '../../../coach/moves';
import { Game } from '../../../engine/game';
import type { BoardProps } from '../../board/Board';
import { useAnalyses } from '../../analyses';
import { useLocalData } from '../../data';
import { usePlayerMove, type PlayerMove } from '../../play/usePlayerMove';
import { arrow } from '../talk/talkBoard';

/** قبل نقلة المدرب: تكفي لتشوف نقلتك وتقرأ. */
export const HIS_MOVE_MS = 900;
/** كم يبقى ما لعبته خارج الخط ظاهرًا مع كلامه. */
export const SHOWN_MS = 2600;
/** المحرك تأخر: نرجّع القطعة بالكلام العام. */
const ENGINE_WAIT_MS = 4000;
/** بعد هذا العدد من الغلط على النقلة نفسها يرجع السهم. */
const SHOW_AFTER = 2;

/** mine دورك. his المدرب يلعب. away نقلة خارج الخط على الرقعة، وسترجع. done انتهى الخط. */
type Phase = 'mine' | 'his' | 'away' | 'done';

/** نقلة خارج الخط: ما لعبته، وأقوى رد عليه إذا كانت أضعف. */
interface Away {
  uci: string;
  reply: string | null;
}

export interface LessonState {
  phase: Phase;
  text: string;
  board: BoardProps;
  move: PlayerMove;
  /** ما لُعب من الخط إلى الآن */
  sans: readonly string[];
  /** السهم ظاهر */
  isShown: boolean;
}

/** درس خط واحد: المدرب يلعب الطرف الثاني، وكل نقلة لي بشرحها أو من ذاكرتي. */
export function useLesson(opening: Opening, pick: LinePick, confirmFirst: boolean): LessonState {
  const { line, mode } = pick;
  const data = useLocalData();
  const analyses = useAnalyses();
  const book = useMemo(() => movesOf(line, opening.side), [line, opening]);
  const [ply, setPly] = useState(0);
  const [away, setAway] = useState<Away | null>(null);
  /** آخر ما قيل عن نقلة خارج الخط، ويبقى إلى أن تلعب */
  const [said, setSaid] = useState<string | null>(null);
  const [wrong, setWrong] = useState(0);
  const [slipped, setSlipped] = useState(false);
  const [ending, setEnding] = useState('');
  const latest = useRef(0);
  useEffect(() => () => void (latest.current += 1), []);

  const next = book[ply];
  const phase: Phase = !next ? 'done' : away ? 'away' : next.isMine ? 'mine' : 'his';
  const game = useMemo(() => new Game(book.slice(0, ply).map(({ uci }) => uci)), [book, ply]);

  const save = (clean: boolean) => {
    const now = new Date();
    const record = afterLesson(data.snapshot.practice, pick, clean, { today: dayOf(now), at: now.toISOString() });
    data.savePractice([record]);
    return returnText(record, dayOf(now));
  };
  const step = () => {
    setSaid(null);
    setWrong(0);
    setPly(ply + 1);
    if (ply + 1 < book.length) return;
    // غلطة من الذاكرة حُفظت وقتها، والإعادة هنا بالحكم نفسه
    setEnding(LESSON_WORDS.done(mode === 'recall' && !slipped, save(!slipped)));
  };

  useEffect(() => {
    if (phase !== 'his') return;
    const timer = setTimeout(step, HIS_MOVE_MS);
    return () => clearTimeout(timer);
  }, [phase, ply]);

  const play = async (uci: string) => {
    if (!next) return;
    const verdict = judgeBookMove(next, uci);
    if (verdict === 'book') return step();
    const id = (latest.current += 1);
    const isCurrent = () => latest.current === id;
    const after = new Game([...book.slice(0, ply).map((move) => move.uci), uci]).position;
    setAway({ uci, reply: null });
    if (verdict !== 'wrong') {
      setSaid(LESSON_WORDS[verdict]);
    } else {
      setWrong(wrong + 1);
      // تُحفظ الآن: الإغلاق بعدها لا يمحو الغلط
      if (mode === 'recall' && !slipped) save(false);
      setSlipped(true);
      const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), ENGINE_WAIT_MS));
      const asked = analyses.study({ id: 'openings', moves: [] }, [[]], after.fen).catch(() => null);
      const lines = (await Promise.race([asked, late])) ?? [];
      if (!isCurrent()) return;
      setSaid(whyWeaker(next.fen, uci, lines));
      setAway({ uci, reply: lines[0]?.pv[0] ?? null });
    }
    setTimeout(() => isCurrent() && setAway(null), SHOWN_MS);
  };

  const { position } = game;
  const move = usePlayerMove(
    { playerColor: opening.side, preview: (from, to) => game.preview(from, to), play: (uci) => void play(uci) },
    { position, outcome: phase === 'mine' ? null : { winner: null, reason: 'resignation' } },
    confirmFirst,
  );

  const isShown = phase === 'mine' && (mode === 'learn' || wrong >= SHOW_AFTER);
  const board = (): BoardProps => {
    if (!away) return { ...move.board, arrows: isShown && next && !move.pending ? [arrow(next.uci, 'best')] : [] };
    const { position: now } = new Game([...book.slice(0, ply).map(({ uci }) => uci), away.uci]);
    return { fen: now.fen, last: uciSquares(away.uci), check: now.checkedKing, arrows: away.reply ? [arrow(away.reply, 'his')] : [] };
  };
  const text = () => {
    if (phase === 'done') return ending;
    if (said) return said;
    if (phase === 'away') return LESSON_WORDS.thinking;
    if (mode === 'learn') return (phase === 'mine' ? next?.why : book[ply - 1]?.why) ?? opening.idea;
    if (ply < 2) return LESSON_WORDS.recall(opening);
    return LESSON_WORDS.yourTurn;
  };
  return { phase, text: text(), board: board(), move, sans: position.sans, isShown };
}
