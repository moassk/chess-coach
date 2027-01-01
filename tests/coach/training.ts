import { vi } from 'vitest';
import type { Chattiness } from '../../src/coach/comment';
import {
  ANSWER_AFTER_MS,
  SHOW_MOVE_MS,
  SHOW_PUNISHMENT_MS,
  Trainer,
  type CoachEngine,
  type TrainingLog,
} from '../../src/coach/trainer';
import type { Color } from '../../src/engine/game';
import { Match, MINIMUM_REPLY_MS } from '../../src/engine/match';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import type { TrainingScript } from '../training';

/** تحليلات محسوبة مسبقًا: كل موقف بنقلاته، والمواقف المباشرة بـ FEN. */
export interface Script {
  positions: ReadonlyMap<string, PositionLines>;
  probes: ReadonlyMap<string, PositionLines>;
}
export const asMaps = ({ positions, probes }: TrainingScript): Script => ({
  positions: new Map(Object.entries(positions)),
  probes: new Map(Object.entries(probes)),
});
export interface Setup {
  /** المباراة إلى قبل النقلة المختبرة */
  moves: readonly string[];
  playerColor: Color;
  replies: string[];
  script: Script;
  limit?: number;
  style?: Chattiness;
  log?: TrainingLog;
  /** كم يتأخر جواب المحرك عن موقف خارج المباراة */
  probeDelay?: number;
}

/** مباراة تدريب بخصم ومحرك مكتوبين، والوقت وهمي (vi.useFakeTimers). */
export function training({ moves, playerColor, replies, script, limit = 4, style = 'chatty', log, probeDelay = 0 }: Setup) {
  let current: readonly string[] = moves;
  const engine: CoachEngine = {
    position: async (ply) => script.positions.get(current.slice(0, ply).join(' ')) ?? null,
    probe: async (fen) => {
      if (probeDelay > 0) await new Promise((resolve) => setTimeout(resolve, probeDelay));
      return script.probes.get(fen) ?? null;
    },
  };
  const trainer = new Trainer({
    playerColor,
    engine,
    limit: () => limit,
    style: () => style,
    ...(log ? { log } : {}),
  });
  const match = new Match({
    playerColor,
    strength: 700,
    playerPoints: 700,
    moves,
    referee: trainer.judge,
    opponent: {
      prepare: async () => undefined,
      choose: async () => {
        const reply = replies.shift();
        if (!reply) throw new Error('انتهت الردود');
        return reply;
      },
    },
  });
  match.subscribe(() => {
    current = match.view.moves;
    trainer.follow();
  });
  trainer.attach(match);
  match.start();
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  return {
    trainer,
    match,
    pass,
    /** يلعب وينتظر القرار والرد */
    play: async (uci: string) => {
      match.play(uci);
      await pass(MINIMUM_REPLY_MS + 10);
    },
    /** يلعب، ويقرأ السؤال قبل أن يجاوب */
    playAndRead: async (uci: string) => {
      match.play(uci);
      await pass(MINIMUM_REPLY_MS + 10 + ANSWER_AFTER_MS);
    },
    /** العقاب كله إلى أن ترجع النقلة */
    punished: () => pass(SHOW_MOVE_MS + SHOW_PUNISHMENT_MS + 10),
  };
}
