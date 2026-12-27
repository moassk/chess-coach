/**
 * ترميز المواقف والنقلات كما يتوقعها Maia-3.
 * منقول من الكود الأصلي: tokenize_board في dataset.py، وget_all_possible_moves في utils.py
 * (https://github.com/CSSLab/maia3، رخصة AGPL-3.0). يُفحص رقمًا برقم في tests/unit/maiaEncoding.test.ts.
 */
import { parseFen, squarePosition, type PieceCode } from '../fen';

export const SQUARES = 64;
export const CHANNELS = 12;
export const MOVE_COUNT = 4352;

/** ترتيب القنوات: قطع صاحب الدور من 0 إلى 5، ثم قطع خصمه من 6 إلى 11. */
const CHANNEL: Record<PieceCode, number> = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
const PROMOTIONS = 'qrbn';
/** أول 4096 رقمًا: كل مربع إلى كل مربع. وبعدها الترقيات. */
const FIRST_PROMOTION = SQUARES * SQUARES;

export const isBlackToMove = (fen: string): boolean => fen.split(' ')[1] === 'b';

/**
 * رقم المربع من a1 = 0 إلى h8 = 63.
 * النموذج يشوف كل موقف من جهة الأبيض، فإذا كان الدور للأسود تنقلب الصفوف.
 */
function squareIndex(file: number, row: number, black: boolean): number {
  return (black ? row : 7 - row) * 8 + file;
}

export function encodePosition(fen: string): Float32Array<ArrayBuffer> {
  const black = isBlackToMove(fen);
  const tokens = new Float32Array(SQUARES * CHANNELS);
  for (const { file, row, piece } of parseFen(fen)) {
    if (!piece) continue;
    const mine = piece.white !== black;
    tokens[squareIndex(file, row, black) * CHANNELS + CHANNEL[piece.kind] + (mine ? 0 : 6)] = 1;
  }
  return tokens;
}

/** رقم النقلة («e2e4» أو «a7a8q») في مخرجات النموذج. */
export function moveIndex(uci: string, black: boolean): number {
  const from = squarePosition(uci.slice(0, 2));
  const to = squarePosition(uci.slice(2, 4));
  const promotion = uci.slice(4);
  if (promotion) {
    const piece = PROMOTIONS.indexOf(promotion);
    if (piece < 0) throw new Error(`ترقية غير معروفة: ${uci}`);
    return FIRST_PROMOTION + (from.file * 8 + to.file) * PROMOTIONS.length + piece;
  }
  return squareIndex(from.file, from.row, black) * SQUARES + squareIndex(to.file, to.row, black);
}

/** يحوّل أرقام النموذج إلى احتمالات مجموعها 1. */
export function softmax(logits: readonly number[]): number[] {
  const highest = Math.max(...logits);
  const weights = logits.map((logit) => Math.exp(logit - highest));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
}
