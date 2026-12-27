import type { CoachId } from '../coach/coaches';
import { sampleGame } from './sampleGame';

type LastMove = readonly [from: string, to: string];

/** مواقف ثابتة للخطوة 1، منقولة من ملفات design/screens. */
export type TrainingState = 'question' | 'why' | 'think';

interface TrainingPosition {
  title: string;
  fen: string;
  last: LastMove;
  /** نقلات المباراة من البداية. null إذا الموقف بدون مباراة */
  moves: string[] | null;
  speech: string;
  speechMore?: string;
  hint?: string;
  focus?: string[];
  steps?: { question: string; answer: string }[];
  currentStep?: number;
}

const pawnThreat = {
  title: 'تدريب: حماية القطع',
  fen: 'r1bqkbnr/2p2ppp/p1np4/1p2p3/2B1P3/3P1N2/PPP2PPP/RNBQ1RK1',
  last: ['b7', 'b5'],
  moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'd6', 'O-O', 'a6', 'd3', 'b5'],
} satisfies Partial<TrainingPosition>;

export const TRAINING_COACH: CoachId = 'abu-saleh';

export const TRAINING: Record<TrainingState, TrainingPosition> = {
  question: {
    ...pawnThreat,
    speech: 'لعبت البيدق لسبب. وش أهدد الحين؟',
    hint: 'اضغط القطعة المهددة',
  },
  why: {
    ...pawnThreat,
    speech: 'بيدقي على b5 يهدد فيلك على c4. إذا تركته، تخسر فيل وتاخذ بيدق.',
    speechMore: 'وين تحطه عشان يكون آمن؟',
    focus: ['c4'],
  },
  think: {
    title: 'تدريب: خطة وسط المباراة',
    fen: 'r1bq1rk1/bpp2pp1/p1np1n1p/4p3/4P3/1BPP1N1P/PP1N1PP1/R1BQ1RK1',
    last: ['h7', 'h6'],
    moves: null,
    speech: 'ما فيه تهديد عليك. أي قطعة عندك نايمة؟',
    steps: [
      { question: 'فيه تهديد عليّ؟', answer: 'لا' },
      { question: 'فيه أكل مجاني؟', answer: 'لا' },
      { question: 'أي قطعة نايمة؟', answer: 'جاوب على الرقعة' },
      { question: 'وين أحسن مكان لها؟', answer: '' },
    ],
    currentStep: 3,
  },
};

/** موقف اللعب الحر والمصنفة: أول 8 نقلات من المباراة التجريبية. */
const quietMoves = sampleGame.moves.filter((move) => move.n <= 8);
const quietLast = quietMoves[quietMoves.length - 1];
if (!quietLast) throw new Error('المباراة التجريبية فارغة');

export const QUIET_GAME = {
  fen: quietLast.fenAfter,
  last: [quietLast.uci.slice(0, 2), quietLast.uci.slice(2, 4)] as LastMove,
  moves: quietMoves.map((move) => move.san),
};

export const PLACEMENT_QUESTION = {
  number: 3,
  total: 8,
  title: 'دورك بالأبيض. وش تلعب؟',
  hint: 'حرّك القطعة على الرقعة. خذ وقتك.',
  fen: 'r2qkbnr/ppp2ppp/2n1p3/3p4/3P2b1/4PN1P/PPP2PP1/RNBQKB1R',
  last: ['e7', 'e6'] as LastMove,
};

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
