import type { PositionLines, SearchLimit } from './lines';

/** الرسائل بين الواجهة وWorker الخاص بـ Stockfish. */
export type StockfishRequest =
  | { type: 'load' }
  | { type: 'analyze'; id: number; moves: readonly string[] }
  /** موقف مباشر خارج المباراة */
  | { type: 'probe'; id: number; fen: string; limit?: SearchLimit }
  | { type: 'stop' };

export type StockfishReply =
  | { type: 'ready'; fromCache: boolean }
  | { type: 'load-failed'; message: string }
  /** null إذا أوقفه stop */
  | { type: 'result'; id: number; lines: PositionLines | null }
  | { type: 'failed'; id: number; message: string };
