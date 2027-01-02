import { useEffect, useMemo, useRef, useState } from 'react';
import type { CoachId } from '../../../coach/coaches';
import type { Drill } from '../../../coach/drills/collect';
import { DEEPER_LIMIT, DEEPER_WAIT_MS, isDoubtful, judgeAnswer, judgeDeeper } from '../../../coach/drills/judge';
import {
  answerSay,
  askDrill,
  HINT_PIECE,
  hintQuestion,
  NO_VERDICT,
  passNeeded,
  punishment,
  rightSay,
  THINKING,
  type DrillMove,
} from '../../../coach/drills/words';
import type { ShowStep } from '../../../coach/talk/showMe';
import { uciSquares } from '../../../coach/moves';
import type { GameRecord } from '../../../data/records';
import { Game, type Color } from '../../../engine/game';
import type { PositionLines, SearchLimit } from '../../../engine/stockfish/lines';
import type { BoardProps } from '../../board/Board';
import { usePlayerMove, type PlayerMove } from '../../play/usePlayerMove';
import { arrow } from '../talk/talkBoard';
import type { DrillEnd } from '../../drills';

/** كم يبقى العقاب ظاهرًا قبل أن ترجع القطعة: يكفي لقراءة جملته. */
export const PUNISH_MS = 2600;
/** بعدها نحكم بما هو محفوظ. الموقف الواحد جزء من الثانية */
export const ENGINE_WAIT_MS = 6000;
export const MOST_TRIES = 2;

/** جواب المحرك، أو null إذا تعطل أو تأخر عن هذا. */
export const within = <T,>(answer: Promise<T | null>, ms: number): Promise<T | null> =>
  Promise.race([answer.catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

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
  coachId: CoachId;
  probe: (fen: string, limit?: SearchLimit) => Promise<PositionLines | null>;
  settle: (clean: boolean) => void;
  onEnd: (end: DrillEnd) => void;
  /** انتهى في هذه الجلسة ورجعت له */
  ended: DrillEnd | undefined;
  /** السؤال. في «متدرجة» سؤال اللغز نفسه، فلا يُعرف أنه من مباراتك */
  ask?: ((turn: Color) => string) | undefined;
}

/** تمرين واحد: محاولتان، وتلميحان، ثم فائدة الجواب أو الجواب نفسه. */
export function useDrill(input: DrillInput): DrillState {
  const { drill, game, lines, played, variant, probe, settle, onEnd, ended, ask = askDrill } = input;
  const ply = drill.sources[0]?.ply ?? 0;
  const { moves, start, base, best } = useMemo(() => {
    const moves = game.moves.slice(0, ply);
    const before = lines[ply] ?? [];
    const base = { moves, previous: lines[ply - 1], before, coachId: input.coachId };
    return { moves, start: new Game(moves), base, best: before[0]?.pv[0] ?? '' };
  }, [game.id, ply, lines]);

  const [phase, setPhase] = useState<Phase>(ended ? (ended.uci ? 'right' : 'answer') : 'ask');
  const [uci, setUci] = useState<string | null>(ended?.uci ?? null);
  const [after, setAfter] = useState<PositionLines>(ended?.after ?? []);
  const [pass, setPass] = useState<PositionLines | null>(ended?.pass ?? null);
  /** يُطلب من أول الموقف، فيجهز قبل الجواب */
  const passing = useRef<Promise<PositionLines | null> | null>(null);
  const [tries, setTries] = useState(0);
  const [hints, setHints] = useState(0);
  /** آخر ما قيل في السؤال: العقاب يبقى إلى المحاولة الثانية */
  const [said, setSaid] = useState<string | null>(null);
  const latest = useRef(0);
  useEffect(() => () => void (latest.current += 1), []);

  const { position } = start;
  const inGame = game.moves[ply] ?? '';
  const drillMove = (move: string, then: PositionLines): DrillMove => ({ ...base, uci: move, after: then, pass });

  useEffect(() => {
    if (ended) return;
    const idle = passNeeded(position.fen, best);
    passing.current = idle ? within(probe(idle), ENGINE_WAIT_MS) : Promise.resolve(null);
    void passing.current.then(setPass);
  }, []);

  const answer = async (move: string) => {
    const id = (latest.current += 1);
    setUci(move);
    setPhase('thinking');
    const next = new Game([...moves, move]).position;
    // نقلة المباراة نفسها ما بعدها محفوظ. ونهاية المباراة من الرقعة
    let then: PositionLines | null = move === inGame ? (lines[ply + 1] ?? null) : null;
    if (!then && !next.outcome) {
      then = await within(probe(next.fen), ENGINE_WAIT_MS);
    }
    const answered = { fen: position.fen, uci: move, before: base.before, after: then, played };
    let verdict = judgeAnswer(answered);
    if (isDoubtful(answered)) {
      const afterBest = new Game([...moves, best]).position.fen;
      const deeper = Promise.all([probe(afterBest, DEEPER_LIMIT), probe(next.fen, DEEPER_LIMIT)]);
      const [first, second] = (await within(deeper, DEEPER_WAIT_MS)) ?? [];
      if (first && second && judgeDeeper(answered, first, second) === 'right') {
        verdict = 'right';
        then = second;
      }
    }
    const idle = await passing.current;
    if (latest.current !== id) return;
    if (verdict === 'unknown') {
      setUci(null);
      setSaid(NO_VERDICT);
      setPhase('ask');
      return;
    }
    settle(verdict === 'right' && tries === 0 && hints === 0);
    setAfter(then ?? []);
    if (verdict === 'right') {
      onEnd({ uci: move, after: then ?? [], pass: idle });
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
      onEnd({ uci: null, after: [], pass });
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
    () => (phase === 'answer' || phase === 'right' ? answerSay(drillMove(inGame, lines[ply + 1] ?? [])) : null),
    [phase, inGame, pass],
  );
  const right = useMemo(
    () => (phase === 'right' && uci ? rightSay(drillMove(uci, after), variant) : null),
    [phase, uci, after, pass],
  );
  const text = () => {
    if (phase === 'thinking') return THINKING;
    if (phase === 'answer') return solution?.say.text ?? '';
    if (right) return right.say.text;
    return said ?? ask(position.turn);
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
      arrows: phase === 'answer' || right?.stronger ? [arrow(best, 'best')] : reply ? [arrow(reply, 'his')] : [],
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
    // «ورّني وش يصير» للأقوى: بعد الجواب، أو إذا ذكرناه
    steps: phase === 'answer' || right?.stronger ? (solution?.steps ?? []) : [],
  };
}
