import { useEffect, useMemo, useRef, useState } from 'react';
import type { CoachId } from '../../../coach/coaches';
import { HINT_PIECE, hintQuestion, punishment, THINKING } from '../../../coach/drills/words';
import { uciSquares } from '../../../coach/moves';
import type { PuzzleResult } from '../../../coach/puzzles/level';
import { solverOf, type Puzzle } from '../../../coach/puzzles/puzzle';
import { checkMove, solutionSteps, wrongMove } from '../../../coach/puzzles/solve';
import { answerText } from '../../../coach/puzzles/why';
import { askPuzzle, KEEP_GOING, solvedText } from '../../../coach/puzzles/words';
import type { ShowStep } from '../../../coach/talk/showMe';
import { Game } from '../../../engine/game';
import type { PositionLines } from '../../../engine/stockfish/lines';
import type { BoardProps } from '../../board/Board';
import { usePlayerMove, type PlayerMove } from '../../play/usePlayerMove';
import { ENGINE_WAIT_MS, MOST_TRIES, PUNISH_MS, within } from '../drills/useDrill';
import { arrow } from '../talk/talkBoard';

/** قبل رد الخصم في الحل: تشوف نقلتك أولًا. */
export const REPLY_MS = 600;

type Phase = 'ask' | 'reply' | 'thinking' | 'punish' | 'right' | 'answer';

export interface PuzzleState {
  phase: Phase;
  text: string;
  note: string | undefined;
  board: BoardProps;
  move: PlayerMove;
  hint: (() => void) | null;
  /** فتح «القطع غير المحمية» في هذا اللغز */
  color: () => void;
  steps: readonly ShowStep[];
}

interface PuzzleInput {
  puzzle: Puzzle;
  coachId: CoachId;
  confirmFirst: boolean;
  probe: (fen: string) => Promise<PositionLines | null>;
  settle: (result: PuzzleResult) => void;
  finish: (isSolved: boolean) => void;
  /** انتهى في هذه الجلسة ورجعت له. undefined: لم ينتهِ */
  solved: boolean | undefined;
}

/** لغز واحد: نقلات الحل بالترتيب، ورد الخصم وحده، ومحاولتان، وتلميحان. */
export function usePuzzle({ puzzle, coachId, confirmFirst, probe, settle, finish, solved }: PuzzleInput): PuzzleState {
  const [played, setPlayed] = useState<readonly string[]>(solved ? puzzle.moves : []);
  const [phase, setPhase] = useState<Phase>(solved === undefined ? 'ask' : solved ? 'right' : 'answer');
  const [wrong, setWrong] = useState<{ uci: string; after: PositionLines; text: string } | null>(null);
  const [tries, setTries] = useState(0);
  /** تلميحات هذه النقلة: تبدأ من جديد مع التي بعدها */
  const [hints, setHints] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const used = useRef({ hint: false, colors: false });
  const latest = useRef(0);
  useEffect(() => () => void (latest.current += 1), []);

  const game = useMemo(() => new Game(played, puzzle.fen), [puzzle, played]);
  const { position } = game;
  const best = puzzle.moves[played.length] ?? '';

  // تحليل الموقف يجهز قبل الجواب، ومنه سبب الغلط
  const analysis = useRef<Promise<PositionLines | null>>(Promise.resolve(null));
  const isAsking = phase === 'ask';
  const analyzed = useRef('');
  useEffect(() => {
    // مرة لكل موقف: الرجوع بعد غلطة لا يعيده
    if (!isAsking || analyzed.current === position.fen) return;
    analyzed.current = position.fen;
    analysis.current = within(probe(position.fen), ENGINE_WAIT_MS);
  }, [position.fen, isAsking]);

  const mistake = async (uci: string) => {
    const id = (latest.current += 1);
    settle('wrong');
    setTries(tries + 1);
    setWrong({ uci, after: [], text: '' });
    setPhase('thinking');
    const next = new Game([...played, uci], puzzle.fen).position;
    const after = next.outcome ? null : await within(probe(next.fen), ENGINE_WAIT_MS);
    const now = await analysis.current;
    if (latest.current !== id) return;
    const { text } = punishment(wrongMove(puzzle, played, uci, now, after, coachId), 0);
    setWrong({ uci, after: after ?? [], text });
    setSaid(text);
    setPhase('punish');
  };

  const answer = (uci: string) => {
    const { right, solved: isSolved } = checkMove(puzzle, played, uci);
    if (!right) return void mistake(uci);
    setPlayed([...played, uci]);
    setHints(0);
    setSaid(null);
    if (!isSolved) return setPhase('reply');
    // الغلط والتلميح حُفظا وقتهما
    if (tries === 0 && !used.current.hint) settle(used.current.colors ? 'colored' : 'clean');
    finish(true);
    setPhase('right');
  };

  // الغلط يرجع لمكانه، وبعد الثانية يظهر الحل
  useEffect(() => {
    if (phase !== 'punish') return;
    const timer = setTimeout(() => {
      setWrong(null);
      if (tries < MOST_TRIES) return setPhase('ask');
      finish(false);
      setPhase('answer');
    }, PUNISH_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'reply') return;
    const timer = setTimeout(() => {
      setPlayed((moves) => puzzle.moves.slice(0, moves.length + 1));
      setPhase('ask');
    }, REPLY_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const move = usePlayerMove(
    { playerColor: solverOf(puzzle), preview: (from, to) => game.preview(from, to), play: answer },
    { position, outcome: isAsking ? null : { winner: null, reason: 'resignation' } },
    confirmFirst,
  );

  const ending = useMemo(() => {
    if (phase === 'right') return { text: solvedText(puzzle, coachId), steps: [] };
    if (phase !== 'answer') return null;
    return { text: answerText(puzzle, played.length), steps: solutionSteps(puzzle, played.length, coachId) };
  }, [phase]);

  const text = () => {
    if (ending) return ending.text;
    if (phase === 'thinking') return THINKING;
    if (phase === 'punish') return wrong?.text ?? '';
    return said ?? (played.length > 0 ? KEEP_GOING : askPuzzle(solverOf(puzzle)));
  };

  const board = (): BoardProps => {
    const shown = phase === 'answer' ? best : wrong?.uci;
    if (!shown || isAsking) {
      const hinted = isAsking && hints >= 2 && !move.pending ? uciSquares(best)[0] : null;
      // مع التلميح: مربع واحد ملوّن، فلا يختلط بآخر نقلة
      return { ...move.board, hint: hinted, ...(hinted ? { last: undefined } : {}) };
    }
    const { position: now } = new Game([...played, shown], puzzle.fen);
    const reply = phase === 'punish' ? wrong?.after[0]?.pv[0] : undefined;
    return {
      fen: now.fen,
      last: uciSquares(shown),
      check: now.checkedKing,
      arrows: phase === 'answer' ? [arrow(best, 'best')] : reply ? [arrow(reply, 'his')] : [],
      ...(phase === 'answer' ? { slide: { key: `answer-${best}`, steps: now.lastSteps } } : {}),
    };
  };

  return {
    phase,
    text: text(),
    note: isAsking && tries > 0 ? 'باقي لك محاولة' : undefined,
    board: board(),
    move,
    hint:
      isAsking && hints < 2
        ? () => {
            move.reset();
            used.current.hint = true;
            // بعد غلطة: محفوظ غلطًا، والتلميح لا يخففه
            if (tries === 0) settle('hinted');
            setHints(hints + 1);
            setSaid(hints === 0 ? hintQuestion(position.fen, best, null) : HINT_PIECE);
          }
        : null,
    color: () => {
      used.current.colors = true;
    },
    steps: ending?.steps ?? [],
  };
}
