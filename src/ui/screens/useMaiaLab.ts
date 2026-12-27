import { useState } from 'react';
import { Maia } from '../../engine/maia/client';
import { compareWithReference, REFERENCE } from '../../engine/maia/compare';
import type { LoadReport } from '../../engine/maia/protocol';

/** المواقف العشرة المختارة، ومعها 30 عشوائيًا للسرعة. */
const POSITIONS = REFERENCE.slice(0, 40);

export interface LabResult {
  load: LoadReport;
  firstMs: number;
  medianMs: number;
  slowestMs: number;
  positions: number;
  sameTopMove: number;
  largestDifference: number;
}

export type LabState =
  | { step: 'idle' }
  | { step: 'loading'; ratio: number | null }
  | { step: 'measuring'; done: number; total: number }
  | { step: 'done'; result: LabResult }
  | { step: 'failed'; message: string };

async function measure(maia: Maia, onState: (state: LabState) => void): Promise<LabResult> {
  onState({ step: 'loading', ratio: null });
  const load = await maia.load((ratio) => onState({ step: 'loading', ratio }));

  const times: number[] = [];
  let sameTopMove = 0;
  let largestDifference = 0;
  for (const [i, position] of POSITIONS.entries()) {
    onState({ step: 'measuring', done: i, total: POSITIONS.length });
    // من طلب الواجهة إلى وصول الرد، مثل ما ينتظر اللاعب
    const started = performance.now();
    const { fen, eloSelf, eloOppo } = position;
    const result = await maia.evaluate({ fen, eloSelf, eloOppo });
    times.push(performance.now() - started);
    const difference = compareWithReference(position, result);
    if (difference.sameTopMove) sameTopMove += 1;
    largestDifference = Math.max(largestDifference, difference.move);
  }

  const sorted = [...times].sort((a, b) => a - b);
  return {
    load,
    firstMs: times[0] ?? 0,
    medianMs: sorted[Math.floor(sorted.length / 2)] ?? 0,
    slowestMs: sorted[sorted.length - 1] ?? 0,
    positions: POSITIONS.length,
    sameTopMove,
    largestDifference,
  };
}

export function useMaiaLab() {
  const [state, setState] = useState<LabState>({ step: 'idle' });
  const start = async () => {
    const maia = new Maia();
    try {
      setState({ step: 'done', result: await measure(maia, setState) });
    } catch (error) {
      setState({ step: 'failed', message: error instanceof Error ? error.message : String(error) });
    } finally {
      maia.close();
    }
  };
  return { state, start };
}
