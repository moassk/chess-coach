import * as ort from 'onnxruntime-web/wasm';
import { legalMoves } from '../rules';
import {
  CHANNELS,
  encodePosition,
  isBlackToMove,
  MOVE_COUNT,
  moveIndex,
  softmax,
  SQUARES,
} from './encoding';

export interface MaiaInput {
  fen: string;
  /** تقييم صاحب الدور */
  eloSelf: number;
  /** تقييم خصمه */
  eloOppo: number;
}

export interface MaiaMove {
  uci: string;
  probability: number;
}

export interface MaiaResult {
  /** النقلات القانونية فقط، من الأعلى احتمالًا. مجموع الاحتمالات 1 */
  moves: MaiaMove[];
  /** لصاحب الدور */
  value: { loss: number; draw: number; win: number };
  milliseconds: number;
}

export interface MaiaSession {
  evaluate(input: MaiaInput): Promise<MaiaResult>;
}

/** يجهّز النموذج. الملفان ينزلان قبلها، فلا يطلب ONNX Runtime شيئًا من الشبكة. */
export async function createMaiaSession(
  runtime: ArrayBuffer,
  model: ArrayBuffer,
): Promise<MaiaSession> {
  ort.env.wasm.wasmBinary = runtime;
  // خيط واحد: GitHub Pages لا يرسل الترويسات التي تحتاجها الخيوط المتعددة
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ['wasm'],
    // المستويات الأعلى فيها خلل مع fp16 في هذا النموذج، حسب صفحة bqrio/maia3-onnx
    graphOptimizationLevel: 'basic',
  });

  return {
    async evaluate({ fen, eloSelf, eloOppo }) {
      const started = performance.now();
      const legal = legalMoves(fen);
      if (legal.length === 0) throw new Error(`لا توجد نقلة قانونية: ${fen}`);
      const output = await session.run({
        tokens: new ort.Tensor('float32', encodePosition(fen), [1, SQUARES, CHANNELS]),
        elo_self: new ort.Tensor('float32', Float32Array.of(eloSelf), [1]),
        elo_oppo: new ort.Tensor('float32', Float32Array.of(eloOppo), [1]),
      });
      const policy = output.logits_move?.data as Float32Array | undefined;
      const outcome = output.logits_value?.data as Float32Array | undefined;
      if (policy?.length !== MOVE_COUNT || outcome?.length !== 3) {
        throw new Error('مخرجات النموذج ليست بالشكل المتوقع');
      }

      const black = isBlackToMove(fen);
      const probabilities = softmax(legal.map((uci) => policy[moveIndex(uci, black)] as number));
      const moves = legal
        .map((uci, i) => ({ uci, probability: probabilities[i] as number }))
        .sort((a, b) => b.probability - a.probability);
      const [loss, draw, win] = softmax([...outcome]) as [number, number, number];
      return { moves, value: { loss, draw, win }, milliseconds: performance.now() - started };
    },
  };
}
