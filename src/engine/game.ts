import { Chess, type Move } from 'chess.js';

export type Color = 'w' | 'b';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

export type EndReason =
  | 'checkmate'
  | 'resignation'
  | 'stalemate'
  | 'repetition'
  | 'fifty-moves'
  | 'insufficient-material';

export interface Outcome {
  /** null يعني تعادل */
  winner: Color | null;
  reason: EndReason;
}

export interface LegalMove {
  /** «e2e4»، والترقية «a7a8q»، والتبييت بنقلة الملك «e1g1» */
  uci: string;
  from: string;
  to: string;
  promotion?: PromotionPiece;
  capture: boolean;
}

/** قطعة تحركت من مربع إلى مربع. التبييت فيه خطوتان: الملك والقلعة. */
export interface Step {
  from: string;
  to: string;
}

/** كل ما تحتاجه الواجهة عن الموقف. الواجهة لا تستورد chess.js. */
export interface Position {
  fen: string;
  turn: Color;
  sans: readonly string[];
  /** خطوات آخر نقلة. فارغة في بداية المباراة */
  lastSteps: readonly Step[];
  /** مربع الملك إذا كان في كش */
  checkedKing: string | null;
  legal: readonly LegalMove[];
  outcome: Outcome | null;
}

export const otherColor = (color: Color): Color => (color === 'w' ? 'b' : 'w');

const uciOf = (move: Move) => `${move.from}${move.to}${move.promotion ?? ''}`;

function toLegalMove(move: Move): LegalMove {
  const base = {
    uci: uciOf(move),
    from: move.from,
    to: move.to,
    capture: move.isCapture() || move.isEnPassant(),
  };
  return move.promotion ? { ...base, promotion: move.promotion as PromotionPiece } : base;
}

function stepsOf(move: Move): Step[] {
  const steps: Step[] = [{ from: move.from, to: move.to }];
  const rank = move.from.charAt(1);
  if (move.isKingsideCastle()) steps.push({ from: `h${rank}`, to: `f${rank}` });
  if (move.isQueensideCastle()) steps.push({ from: `a${rank}`, to: `d${rank}` });
  return steps;
}

/** المات أولًا: لو اجتمع مع 50 نقلة فهو مات. */
function outcomeOf(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { winner: otherColor(chess.turn()), reason: 'checkmate' };
  if (chess.isStalemate()) return { winner: null, reason: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient-material' };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty-moves' };
  return null;
}

/** مباراة واحدة بقوانين الشطرنج كاملة. تبدأ من موقف وتقبل النقلات القانونية فقط. */
export class Game {
  readonly #chess: Chess;
  #lastSteps: readonly Step[] = [];
  #position: Position | null = null;

  constructor(moves: readonly string[] = [], startFen?: string) {
    this.#chess = new Chess(startFen);
    for (const uci of moves) this.play(uci);
  }

  /** يرمي خطأ إذا كانت النقلة غير قانونية أو المباراة منتهية. */
  play(uci: string): void {
    if (outcomeOf(this.#chess)) throw new Error(`المباراة منتهية، والنقلة ${uci} مرفوضة`);
    this.#lastSteps = stepsOf(this.#move(uci));
    this.#position = null;
  }

  /** مباشرة بدون حساب كل النقلات، عشان المباراة الطويلة المحفوظة تنفتح بسرعة. */
  #move(uci: string): Move {
    const refuse = () => new Error(`نقلة غير قانونية: ${uci} في ${this.#chess.fen()}`);
    let move: Move;
    try {
      const promotion = uci.slice(4);
      move = this.#chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        ...(promotion ? { promotion } : {}),
      });
    } catch {
      throw refuse();
    }
    // chess.js يتجاهل حرف ترقية زائدًا على نقلة عادية
    if (uciOf(move) !== uci) {
      this.#chess.undo();
      throw refuse();
    }
    return move;
  }

  get position(): Position {
    this.#position ??= this.#read();
    return this.#position;
  }

  /**
   * شكل الرقعة بعد نقلة لم تُؤكَّد. الموقف نفسه لا يتغير.
   * إذا كانت ترقية بدون قطعة، يبقى البيدق على الصف الأخير إلى أن يختار اللاعب.
   */
  preview(from: string, to: string): { fen: string; steps: readonly Step[] } {
    const legal = this.position.legal.find((move) => move.from === from && move.to === to);
    if (!legal) throw new Error(`نقلة غير قانونية: ${from}${to}`);
    const preview = new Chess(this.#chess.fen());
    const move = preview.move({ from, to, ...(legal.promotion ? { promotion: 'q' } : {}) });
    if (legal.promotion) preview.put({ type: 'p', color: move.color }, move.to);
    return { fen: preview.fen(), steps: stepsOf(move) };
  }

  #read(): Position {
    const chess = this.#chess;
    const outcome = outcomeOf(chess);
    const [king] = chess.findPiece({ type: 'k', color: chess.turn() });
    return {
      fen: chess.fen(),
      turn: chess.turn(),
      sans: chess.history(),
      lastSteps: this.#lastSteps,
      checkedKing: chess.isCheck() && king ? king : null,
      legal: outcome ? [] : chess.moves({ verbose: true }).map(toLegalMove),
      outcome,
    };
  }
}
