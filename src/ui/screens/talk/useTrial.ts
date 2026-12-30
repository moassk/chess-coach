import { useEffect, useMemo, useRef, useState } from 'react';
import { chanceIn, trialMoves, trialTalk, type Trial } from '../../../coach/talk/trial';
import type { Say, TalkGame } from '../../../coach/talk/game';
import { uciSquares } from '../../../coach/moves';
import { Game, type Position } from '../../../engine/game';
import type { PositionLines } from '../../../engine/stockfish/lines';
import type { BoardArrow } from '../../board/Board';
import { usePlayerMove, type PlayerMove } from '../../play/usePlayerMove';
import { chanceFor } from './talkBoard';
import { useInstead } from './useInstead';

type Probe = (fen: string) => Promise<PositionLines | null>;

/** ما حُسب لتجربة بعينها. id رقم الطلب الذي حسبه، وصفر: ما زال يُحسب. */
interface Answer {
  id: number;
  /** تحليل المواقف برقمها من أول المباراة */
  lines: ReadonlyMap<number, PositionLines>;
}

export interface TrialState {
  trial: Trial;
  position: Position;
  /** المحرك يحسب آخر موقف */
  isBusy: boolean;
  /** فرصتك قبل التجربة والآن. null: لم تُحسب */
  before: number | null;
  now: number | null;
  /** بدأت بنقلة بدل نقلة المباراة: فرصتك بعد التي لُعبت فعلًا. null: ليست كذلك */
  played: number | null;
  says: Say[];
  /** أقوى رد في الموقف الحالي. null: لم يُحسب، أو انتهت المباراة */
  reply: string | null;
  arrows: BoardArrow[];
  linesAt: (ply: number) => PositionLines | undefined;
}

export interface TrialControls {
  /** null: لا تجربة */
  state: TrialState | null;
  /** تحريك القطع على الموقف المعروض، أو على التجربة */
  move: PlayerMove;
  /** يبدأ من موقف بلا نقلة: «كمّل التجربة» */
  open: (base: readonly string[]) => void;
  playReply: () => void;
  undo: () => void;
  close: () => void;
}

/**
 * وضع التجربة: نقلات للطرفين من الموقف المعروض. كله في الذاكرة: لا سجل ولا تحليل محفوظ ولا أجوبة.
 * shown نقلات الموقف المعروض من أول المباراة. isPlayed: آخرها نقلة المباراة المعروضة في «لعبت»، فقطعة لمن
 * لعبها تبدأ من الموقف قبلها، مكانها. لكل تغيير رقم طلب، وجواب أي رقم غير الأخير يُهمل.
 */
export function useTrial(
  game: TalkGame,
  shown: readonly string[],
  isPlayed: boolean,
  probe: Probe,
): TrialControls {
  const [trial, setTrial] = useState<Trial | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const latest = useRef(0);
  /** الطلبات بالدور: القديم الذي لم يبدأ لا يصل للمحرك */
  const queue = useRef<Promise<void>>(Promise.resolve());

  const moves = trial ? trialMoves(trial) : shown;
  const key = moves.join(' ');
  const engine = useMemo(() => new Game(moves), [key]);
  const { position } = engine;

  // الموقف نفسه بعد نقلات المباراة تحليله محفوظ، بالحد نفسه
  const savedAt = (ply: number): PositionLines | undefined => {
    const isReal = moves.slice(0, ply).every((uci, i) => game.review.moves[i]?.uci === uci);
    const lines = isReal ? game.lines[ply] : undefined;
    return lines && lines.length > 0 ? lines : undefined;
  };

  const compute = (next: Trial) => {
    const id = (latest.current += 1);
    const isCurrent = () => latest.current === id;
    const all = trialMoves(next);
    // الموقف الذي بدأت منه للمقارنة، وما قبل آخر نقلة لنعرف وش غيّرت، والموقف الآن
    const wanted = [...new Set([next.base.length, all.length - 1, all.length])].filter(
      (ply) => ply >= next.base.length,
    );
    // ما حُسب قبل النقلة الأخيرة ما زال صحيحًا، لأن أول التجربة لم يتغير
    const known = new Map<number, PositionLines>();
    if (trial && answer && next.base.join() === trial.base.join()) {
      for (const [ply, lines] of answer.lines) {
        const isSame = all.slice(0, ply).join() === trialMoves(trial).slice(0, ply).join();
        if (ply <= all.length && isSame) known.set(ply, lines);
      }
    }
    setTrial(next);
    setAnswer({ id: 0, lines: known });
    queue.current = queue.current.then(async () => {
      const lines = new Map(known);
      for (const ply of wanted) {
        if (!isCurrent()) return;
        const { fen, outcome } = new Game(all.slice(0, ply)).position;
        const isReal = all.slice(0, ply).every((uci, i) => game.review.moves[i]?.uci === uci);
        const saved = isReal ? game.lines[ply] : undefined;
        // انتهت المباراة: النتيجة من الرقعة، ولا يُسأل المحرك
        if (outcome || lines.has(ply) || saved?.length) continue;
        const found = await probe(fen).catch(() => null);
        if (found && found.length > 0) lines.set(ply, found);
      }
      if (isCurrent()) setAnswer({ id, lines });
    });
  };
  const close = () => {
    latest.current += 1;
    setTrial(null);
    setAnswer(null);
  };
  // خرج من المكان: ما يصل بعدها يُهمل
  useEffect(() => () => void (latest.current += 1), []);

  // سهما لوحة المفاتيح ينقلان بين نقلات المباراة، وضغطة بالغلط تضيّع التجربة
  const isOn = trial !== null;
  useEffect(() => {
    if (!isOn) return;
    const hold = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', hold, true);
    return () => window.removeEventListener('keydown', hold, true);
  }, [isOn]);

  // نقلة المباراة التي بدأت بدالها، برقمها من صفر
  const [replaced, setReplaced] = useState<number | null>(null);
  const start: Trial = trial ?? { base: shown, tried: [] };
  const play = (uci: string) => {
    if (position.outcome || !position.legal.some((one) => one.uci === uci)) return;
    if (!trial) setReplaced(null);
    compute({ ...start, tried: [...start.tried, uci] });
  };
  // الدور لمن في الموقف، لك أو له، وبلا تأكيد: لا شيء يضيع هنا
  const next = usePlayerMove(
    { playerColor: position.turn, preview: (from, to) => engine.preview(from, to), play },
    { position, outcome: position.outcome },
    false,
  );

  // موقف معروض غيره: القطعة المختارة كانت من الذي قبله
  useEffect(() => next.reset(), [shown.join()]);
  const move = useInstead(!trial && isPlayed ? shown : null, position, next, (uci) => {
    setReplaced(shown.length - 1);
    compute({ base: shown.slice(0, -1), tried: [uci] });
  });

  const state = useMemo((): TrialState | null => {
    if (!trial) return null;
    const linesAt = (ply: number) => savedAt(ply) ?? answer?.lines.get(ply);
    const isBusy = !answer || answer.id === 0;
    const base = new Game(trial.base).position;
    const lines = isBusy ? undefined : linesAt(moves.length);
    const reply = position.outcome ? null : (lines?.[0]?.pv[0] ?? null);
    const [from = '', to = ''] = reply ? uciSquares(reply) : [];
    const kind = position.turn === game.player ? 'best' : 'his';
    return {
      trial,
      position,
      isBusy,
      before: chanceIn(game, base, linesAt(trial.base.length)),
      now: isBusy ? null : chanceIn(game, position, lines),
      played: replaced === null ? null : chanceFor(game, replaced, 'played'),
      says: isBusy ? [{ text: 'لحظة، أشوفها.', focus: [] }] : trialTalk(game, trial, linesAt),
      reply,
      arrows: reply ? [{ from, to, kind }] : [],
      linesAt,
    };
  }, [trial, answer, position, replaced]);

  return {
    state,
    move,
    open: (base) => {
      setReplaced(null);
      compute({ base, tried: [] });
    },
    playReply: () => {
      if (state?.reply) play(state.reply);
    },
    undo: () => {
      move.reset();
      if (trial && trial.tried.length > 0) compute({ ...trial, tried: trial.tried.slice(0, -1) });
    },
    close: () => {
      move.reset();
      close();
    },
  };
}
