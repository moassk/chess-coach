import { Chess, type Square } from 'chess.js';
import type { Color } from './game';
import type { PieceCode } from './fen';

export interface ScenePiece {
  square: string;
  kind: PieceCode;
  color: Color;
}

/** قيمة القطع بالبيادق. الملك لا يؤكل، وقيمته هنا للمقارنة فقط. */
export const PIECE_VALUES: Record<PieceCode, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const valueOf = ({ kind }: { kind: PieceCode }): number => PIECE_VALUES[kind];

const ORDER: PieceCode[] = ['q', 'r', 'b', 'n', 'p'];

/**
 * موقف للقراءة: القطع، ومن يهاجم ماذا، وماذا يحصل بعد نقلة.
 * كل ما يقوله المدرب عن الرقعة يأتي من هنا، فلا يذكر قطعة غير موجودة.
 */
export class Scene {
  readonly fen: string;
  readonly #chess: Chess;

  constructor(fen: string) {
    this.fen = fen;
    this.#chess = new Chess(fen);
  }

  get turn(): Color {
    return this.#chess.turn();
  }

  get isCheckmate(): boolean {
    return this.#chess.isCheckmate();
  }

  get isStalemate(): boolean {
    return this.#chess.isStalemate();
  }

  get isCheck(): boolean {
    return this.#chess.isCheck();
  }

  at(square: string): ScenePiece | null {
    const piece = this.#chess.get(square as Square);
    return piece ? { square, kind: piece.type, color: piece.color } : null;
  }

  /** قطع اللون من الأغلى. */
  pieces(color: Color): ScenePiece[] {
    return this.#chess
      .board()
      .flat()
      .flatMap((piece) =>
        piece?.color === color ? [{ square: piece.square, kind: piece.type, color }] : [],
      )
      .sort((a, b) => valueOf(b) - valueOf(a));
  }

  /** قطع اللون التي تهاجم المربع (أو تحميه إذا كان عليه قطعة لها). */
  attackers(square: string, color: Color): ScenePiece[] {
    return this.#chess
      .attackers(square as Square, color)
      .flatMap((from) => this.at(from) ?? [])
      .sort((a, b) => valueOf(a) - valueOf(b));
  }

  /** قطع صاحب الدور التي تقدر تنتقل قانونيًا إلى المربع وتأكل ما عليه. */
  capturers(square: string): ScenePiece[] {
    const from = this.#chess
      .moves({ verbose: true })
      .filter((move) => move.to === square && move.captured !== undefined)
      .map((move) => move.from);
    return [...new Set(from)].flatMap((name) => this.at(name) ?? []);
  }

  /** القطعة التي تأكلها هذه النقلة، ومنها الأخذ بالمرور. */
  captured(uci: string): ScenePiece | null {
    const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
    const target = this.at(to);
    if (target) return target.color === this.turn ? null : target;
    const isPawn = this.at(from)?.kind === 'p';
    return isPawn && from.charAt(0) !== to.charAt(0) ? this.at(`${to.charAt(0)}${from.charAt(1)}`) : null;
  }

  /**
   * كم يكسب صاحب الدور إذا بدأ الأكل على هذا المربع، وكل طرف يأخذ بأرخص قطعة ويتوقف متى شاء.
   * صفر إذا لا يستفيد.
   */
  exchange(square: string): number {
    const target = this.at(square);
    const [taker] = this.capturers(square).sort((a, b) => valueOf(a) - valueOf(b));
    if (!target || !taker) return 0;
    // بيدق يأكل على الصف الأخير يترقى، والحساب هنا للأكل وحده
    const last = taker.kind === 'p' && /[18]$/.test(square) ? 'q' : '';
    const next = this.after(`${taker.square}${square}${last}`);
    return next ? Math.max(0, valueOf(target) - next.exchange(square)) : 0;
  }

  /**
   * قطعة صاحب الدور التي يقدر يرد بها على هذا المربع بدون أن يخسر أكثر مما ياخذ، ولا يسمح بمات في نقلة.
   * null إذا لا رد، أو كل رد يخسّره.
   */
  retaker(square: string): ScenePiece | null {
    const target = this.at(square);
    if (!target) return null;
    const safe = this.capturers(square)
      .sort((a, b) => valueOf(a) - valueOf(b))
      .find((taker) => {
        const last = taker.kind === 'p' && /[18]$/.test(square) ? 'q' : '';
        const next = this.after(`${taker.square}${square}${last}`);
        return next && valueOf(target) >= next.exchange(square) && !next.matesInOne;
      });
    return safe ?? null;
  }

  /** كل نقلات صاحب الدور القانونية. */
  replies(): string[] {
    return this.#chess
      .moves({ verbose: true })
      .map(({ from, to, promotion = '' }) => `${from}${to}${promotion}`);
  }

  /** عند صاحب الدور نقلة تعطي كش مات. */
  get matesInOne(): boolean {
    return this.#chess.moves().some((san) => san.endsWith('#'));
  }

  /** نقلات صاحب الدور التي تعطي كش مات. الترقية بأكثر من قطعة تُحسب واحدة، والوزير أولًا. */
  matingMoves(): { uci: string; san: string }[] {
    if (!this.matesInOne) return [];
    const mates = this.#chess
      .moves({ verbose: true })
      .filter(({ san }) => san.endsWith('#'))
      .sort((a, b) => Number(b.promotion === 'q') - Number(a.promotion === 'q'));
    return mates
      .filter(({ from, to }, i) => mates.findIndex((one) => one.from === from && one.to === to) === i)
      .map(({ from, to, promotion = '', san }) => ({ uci: `${from}${to}${promotion}`, san }));
  }

  /** نفس الرقعة والدور للطرف الثاني: «لو مرّرت دورك». null في الكش، لأن التمرير فيه غير ممكن. */
  pass(): Scene | null {
    if (this.isCheck) return null;
    const [board, turn, castling, , ...counters] = this.fen.split(' ');
    return new Scene([board, turn === 'w' ? 'b' : 'w', castling, '-', ...counters].join(' '));
  }

  /** كم نقلة قانونية لهذه القطعة. */
  mobility(square: string): number {
    return this.#chess.moves({ square: square as Square, verbose: true }).length;
  }

  /** هل عند صاحب الدور نقلة قانونية توصل قطعة من هذا النوع إلى المربع. */
  canReach(kind: PieceCode, square: string): boolean {
    return this.#chess
      .moves({ piece: kind, verbose: true })
      .some((move) => move.to === square);
  }

  /** عمود بلا أي بيدق. */
  isOpenFile(square: string): boolean {
    return !['w', 'b'].some((color) =>
      this.pieces(color as Color).some(
        ({ kind, square: at }) => kind === 'p' && at.charAt(0) === square.charAt(0),
      ),
    );
  }

  /** الموقف بعد نقلة، أو null إذا كانت غير قانونية هنا. */
  after(uci: string): Scene | null {
    const next = new Chess(this.fen);
    try {
      const promotion = uci.slice(4);
      next.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(promotion ? { promotion } : {}) });
    } catch {
      return null;
    }
    return new Scene(next.fen());
  }

  /** الموقف نفسه وقطعة منه في مربع ثانٍ فاضي، بلا دور يُستهلك: «لو كان البيدق هناك». null إذا لا يمكن. */
  withMoved(from: string, to: string): Scene | null {
    const piece = this.at(from);
    if (!piece || this.at(to)) return null;
    const next = new Chess(this.fen);
    next.remove(from as Square);
    next.put({ type: piece.kind, color: piece.color }, to as Square);
    return new Scene(next.fen());
  }

  /** مجموع قطع اللون ناقص قطع خصمه، بالبيادق. */
  balance(color: Color): number {
    return ORDER.reduce((sum, kind) => {
      const count = (side: Color) => this.#chess.findPiece({ type: kind, color: side }).length;
      return sum + PIECE_VALUES[kind] * (count(color) - count(color === 'w' ? 'b' : 'w'));
    }, 0);
  }
}
