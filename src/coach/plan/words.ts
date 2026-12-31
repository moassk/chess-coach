import { movesText } from '../countText';
import { by, mine, pieceName, yourName, yours } from '../pieceText';
import type { Goal } from './goal';
import type { VoidReason } from './progress';

/** ماذا تفعل. */
export function whatText(goal: Goal): string {
  switch (goal.kind) {
    case 'develop':
      return `طلّع ${yours(goal.piece)}`;
    case 'castle':
      return 'بيّت';
    case 'rook-file':
      return `حط قلعة على عمود ${goal.file}`;
    case 'improve':
      return `حسّن ${yours(goal.piece)}`;
    case 'weak-pawn':
      return `اضغط على ${mine(goal.pawn)}`;
    case 'push':
      return `ادفع بيدقك من ${goal.pawn.square} إلى ${goal.to}`;
    case 'trade':
      return 'بدّل القطع لا البيادق';
    case 'king':
      return 'قرّب قطعك من ملكي';
  }
}

/** ولماذا. */
export function whyText(goal: Goal): string {
  switch (goal.kind) {
    case 'develop':
      return `${by(goal.piece, 'ما زال في مكانه', 'ما زالت في مكانها')} الأول وما يشارك.`;
    case 'castle':
      return 'ملكك يبعد عن الوسط، وقلعتك تدخل اللعب.';
    case 'rook-file':
      return goal.open ? 'العمود مفتوح، ما فيه ولا بيدق.' : 'ما عليه بيدق لك يسدّها، وآخره بيدق لي.';
    case 'improve': {
      const few = goal.moves === 0 ? `ما ${by(goal.piece, 'له', 'لها')} ولا نقلة` : `${by(goal.piece, 'له', 'لها')} ${movesText(goal.moves)}`;
      return `أضعف قطعة عندك: ${few}.`;
    }
    case 'weak-pawn':
      return 'ما يحميه بيدق، ولا يقدر.';
    case 'push': {
      const { gain, other } = goal;
      if (gain === 'kicks') return `يطرد ${mine(other)}.`;
      return gain === 'center' ? `يهاجم ${mine(other)} في الوسط.` : `يفتح الخط ل${yourName(other)} على ${other.square}.`;
    }
    case 'trade':
      return 'أنت متقدم، وكل تبديل يقرّبك من الفوز.';
    case 'king':
      return goal.shield === 0 ? 'ما قدامه ولا بيدق.' : 'ما قدامه إلا بيدق واحد.';
  }
}

/** جملتان: ماذا تفعل، ولماذا. */
export const planText = (goal: Goal): string => `${whatText(goal)}. ${whyText(goal)}`;

/** في السطر الصغير: «قلعة على عمود d». */
function shortText(goal: Goal): string {
  switch (goal.kind) {
    case 'rook-file':
      return `قلعة على عمود ${goal.file}`;
    case 'push':
      return `ادفع بيدق ${goal.pawn.square} إلى ${goal.to}`;
    case 'develop':
      return `طلّع ${pieceName(goal.piece)} من ${goal.piece.square}`;
    case 'improve':
      return `حسّن ${pieceName(goal.piece)} على ${goal.piece.square}`;
    case 'trade':
      return 'بدّل القطع';
    default:
      return whatText(goal);
  }
}

export const VOID_TEXT: Record<VoidReason, string> = {
  taken: 'القطعة راحت',
  blocked: 'الطريق انسد',
  'no-right': 'ما عاد تقدر تبيّت',
  'no-rook': 'ما بقى لك قلعة',
  'file-closed': 'العمود ما عاد لك',
  'pawn-gone': 'البيدق ما عاد مكانه',
  'pawn-safe': 'صار يحميه بيدق',
  'no-lead': 'ما عدت متقدم بالقطع',
  'king-safe': 'ملكي ما عاد مكشوف',
  'no-queen': 'الوزير راح، وما عاد فيه هجوم',
  stale: 'ما عادت تنفع الحين',
};

export const PLAN_WORDS = {
  line: (goal: Goal): string => `خطتك: ${shortText(goal)}`,
  /** لا خطة تثبت. «متوازن» فقط إذا كان كذلك */
  none: (balanced: boolean): string =>
    `${balanced ? 'موقفك متوازن. ' : ''}حسّن أضعف قطعة عندك، وقبل كل نقلة شوف وش أهدد.`,
  done: (goal: Goal): string => `زين، تحققت خطتك: ${shortText(goal)}.`,
  void: (goal: Goal, reason: VoidReason): string => `خطتك بطلت: ${shortText(goal)}. ${VOID_TEXT[reason]}.`,
  /** «وش أسوي؟» ولا تهديد. asks: وبعدها السؤال الثالث */
  remind: (goal: Goal, safe: boolean, asks: boolean): string =>
    asks
      ? `خطتك: ${shortText(goal)}. وأي قطعة تقدر تحسّن مكانها؟`
      : `${safe ? 'ما فيه تهديد عليك. ' : ''}كمّل خطتك: ${shortText(goal)}.`,
};
