/** تصنيف النقلات: الأسماء والترتيب كما في شاشة نهاية المباراة. */
export const MOVE_LABELS = {
  great: 'رائع',
  best: 'أفضل نقلة',
  good: 'جيد',
  weak: 'ضعيفة',
  mistake: 'خطأ',
  miss: 'فرصة ضائعة',
  blunder: 'خطأ كبير',
} as const;

export type MoveLabel = keyof typeof MOVE_LABELS;

export const LABEL_ORDER = Object.keys(MOVE_LABELS) as MoveLabel[];

export type Side = 'w' | 'b';

/** ما تعرضه الشاشات عن نقلة. مباراة المثال في الملف فيها هذا فقط. */
export interface LabeledMove {
  /** رقم النقلة في المباراة */
  n: number;
  side: Side;
  san: string;
  uci: string;
  label: MoveLabel;
  /** كم نقصت فرصة الفوز بالنقاط المئوية */
  loss: number;
  bestSan: string;
  bestUci: string;
  fenAfter: string;
}

/** نقلة حللناها نحن. */
export interface AnalyzedMove extends LabeledMove {
  fenBefore: string;
  /** فرصة فوز صاحب النقلة قبلها وبعدها، من 0 إلى 100 */
  chanceBefore: number;
  chanceAfter: number;
  /** صار «خطأ» أو «خطأ كبير» لأنه سلّم قطعة أو سمح بكش مات، وفرصتك ما نزلت: كانت قريبة من صفر */
  gaveAway: boolean;
}

const PIECE_NAMES: Record<string, string> = {
  K: 'الملك',
  Q: 'الوزير',
  R: 'القلعة',
  B: 'الفيل',
  N: 'الحصان',
};

/** «Nd5» تصير «الحصان إلى d5». */
export function describeMove(san: string): string {
  if (san.startsWith('O-O-O')) return 'تبييت طويل';
  if (san.startsWith('O-O')) return 'تبييت قصير';
  const target = san.match(/([a-h][1-8])(?:=[QRBN])?[+#]?$/)?.[1];
  if (!target) throw new Error(`نقلة غير مفهومة: ${san}`);
  const piece = PIECE_NAMES[san.charAt(0)] ?? 'البيدق';
  return `${piece} إلى ${target}`;
}

/** نقلتان لهما الوصف نفسه، مثل حصانين يوصلان f3: يُذكر من أين. «الحصان من g5 إلى f3». */
export function describeApart(san: string, uci: string, other: string): string {
  const described = describeMove(san);
  if (described !== describeMove(other)) return described;
  return described.replace(' إلى ', ` من ${uci.slice(0, 2)} إلى `);
}

/** «e2e4» تصير ['e2', 'e4']. */
export function uciSquares(uci: string): [from: string, to: string] {
  return [uci.slice(0, 2), uci.slice(2, 4)];
}
