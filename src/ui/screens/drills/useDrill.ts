import { useEffect, useMemo, useRef, useState } from 'react';
import type { Drill } from '../../../coach/drills/collect';
import { judgeAnswer } from '../../../coach/drills/judge';
import {
  answerSay,
  askDrill,
  HINT_PIECE,
  hintQuestion,
  NO_VERDICT,
  punishment,
  rightSay,
  THINKING,
  type DrillMove,
} from '../../../coach/drills/words';
import type { ShowStep } from '../../../coach/talk/showMe';
import { uciSquares } from '../../../coach/moves';
import type { GameRecord } from '../../../data/records';
import { Game } from '../../../engine/game';
import type { PositionLines } from '../../../engine/stockfish/lines';
import type { BoardProps } from '../../board/Board';
import { usePlayerMove, type PlayerMove } from '../../play/usePlayerMove';
import { arrow } from '../talk/talkBoard';
import type { DrillEnd } from '../../drills';

/** كم يبقى العقاب ظاهرًا قبل أن ترجع القطعة: يكفي لقراءة جملته. */
export const PUNISH_MS = 2600;
/** بعدها نحكم بما هو محفوظ. الموقف الواحد جزء من الثانية */
const ENGINE_WAIT_MS = 6000;
const MOST_TRIES = 2;

type Phase = 'ask' | 'thinking' | 'punish' | 'right' | 'answer';

export interface DrillState {
  phase: Phase;
  text: string;
  /** سطر «أنت»: باقي محاولة، أو لا شيء */
  note: string | undefined;
  board: BoardProps;
  move: PlayerMove;
  /** null: لا تلميح بعد هذا */
  hint: (() => void) | null;
  steps: readonly ShowStep[];
}

interface DrillInput {
  drill: Drill;
  /** المباراة التي منها الموقف، وتحليلها */
  game: GameRecord;
  lines: readonly PositionLines[];
  /** ما لعبته في الموقف نفسه، في كل مبارياته */
  played: readonly string[];
  variant: number;
  confirmFirst: boolean;
  probe: (fen: string) => Promise<PositionLines | null>;
  settle: (clean: boolean) => void;
  onEnd: (end: DrillEnd) => void;
  /** انتهى في هذه الجلسة ورجعت له */
  ended: DrillEnd | undefined;
}

/** تمرين واحد: محاولتان، وتلميحان، ثم فائدة الجواب أو الجواب نفسه. */
export function useDrill(input: DrillInput): DrillState {
  const { drill, game, lines, played, variant, probe, settle, onEnd, ended } = input;
  const ply = drill.sources[0]?.ply ?? 0;
  const { moves, start, base, best } = useMemo(() => {
    const moves = game.moves.slice(0, ply);
    const before = lines[ply] ?? [];
    const base = { moves, previous: lines[ply - 1], before, coachId: game.coachId };
    return { moves, start: new Game(moves), base, best: before[0]?.pv[0] ?? '' };
  }, [game.id, ply, lines]);

  const [phase, setPhase] = useState<Phase>(ended ? (ended.uci ? 'right' : 'answer') : 'ask');
  const [uci, setUci] = useState<string | null>(ended?.uci ?? null);
  const [after, setAfter] = useState<PositionLines>([]);
  const [tries, setTries] = useState(0);
  const [hints, setHints] = useState(0);
  /** آخر ما قيل في السؤال: العقاب يبقى إلى المحاولة الثانية */
  const [said, setSaid] = useState<string | null>(null);
  const latest = useRef(0);
  useEffect(() => () => void (latest.current += 1), []);

  const { position } = start;
  const inGame = game.moves[ply] ?? '';
  const drillMove = (move: string, then: PositionLines): DrillMove => ({ ...base, uci: move, after: then });

  const answer = async (move: string) => {
    const id = (latest.current += 1);
    setUci(move);
    setPhase('thinking');
    const next = new Game([...moves, move]).position;
    // نقلة المباراة نفسها ما بعدها محفوظ. ونهاية المباراة من الرقعة
    let then: PositionLines | null = move === inGame ? (lines[ply + 1] ?? null) : null;
    if (!then && !next.outcome) {
      const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), ENGINE_WAIT_MS));
      then = await Promise.race([probe(next.fen).catch(() => null), late]);
    }
    if (latest.current !== id) return;
    const verdict = judgeAnswer({ fen: position.fen, uci: move, before: base.before, after: then, played });
    if (verdict === 'unknown') {
      setUci(null);
      setSaid(NO_VERDICT);
      setPhase('ask');
      return;
    }
    settle(verdict === 'right' && tries === 0 && hints === 0);
    setAfter(then ?? []);
    if (verdict === 'right') {
      onEnd({ uci: move });
      setPhase('right');
      return;
    }
    setTries(tries + 1);
    setSaid(punishment(drillMove(move, then ?? []), variant).text);
    setPhase('punish');
  };

  // الغلط يرجع لمكانه، وبعد الثانية يظهر الجواب
  useEffect(() => {
    if (phase !== 'punish') return;
    const timer = setTimeout(() => {
      setUci(null);
      if (tries < MOST_TRIES) return setPhase('ask');
      onEnd({ uci: null });
      setPhase('answer');
    }, PUNISH_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  const isAsking = phase === 'ask';
  const move = usePlayerMove(
    {
      playerColor: position.turn,
      preview: (from, to) => start.preview(from, to),
      play: (chosen) => void answer(chosen),
    },
    { position, outcome: isAsking ? null : { winner: null, reason: 'resignation' } },
    input.confirmFirst,
  );

  const solution = useMemo(
    () => (phase === 'answer' ? answerSay(drillMove(inGame, lines[ply + 1] ?? [])) : null),
    [phase, inGame],
  );
  const text = () => {
    if (phase === 'thinking') return THINKING;
    if (phase === 'answer') return solution?.say.text ?? '';
    if (phase === 'right' && uci) return rightSay(drillMove(uci, after), variant).text;
    return said ?? askDrill(position.turn);
  };

  const board = (): BoardProps => {
    const last = moves[moves.length - 1];
    if (isAsking) {
      const { pending } = move;
      const hinted = hints >= 2 ? uciSquares(best)[0] : null;
      // مع التلميح: مربع واحد ملوّن، فلا يختلط بآخر نقلة
      const [from, to] = last && !hinted ? uciSquares(last) : [];
      return {
        ...move.board,
        ...(pending ? {} : { last: from && to ? ([from, to] as const) : undefined }),
        hint: pending ? null : hinted,
      };
    }
    const shown = phase === 'answer' ? best : (uci ?? '');
    const { position: now } = new Game([...moves, shown]);
    const reply = phase === 'punish' ? after[0]?.pv[0] : undefined;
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
            settle(false);
            setHints(hints + 1);
            setSaid(hints === 0 ? hintQuestion(position.fen, best, drill.kind) : HINT_PIECE);
          }
        : null,
    steps: solution?.steps ?? [],
  };
}
