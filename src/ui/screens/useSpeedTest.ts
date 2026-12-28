import { useState } from 'react';
import { Maia } from '../../engine/maia/client';
import { measureSpeed, type SpeedReport } from '../../engine/speed';
import { Stockfish } from '../../engine/stockfish/client';

export type SpeedState =
  | { step: 'idle' }
  | { step: 'loading'; ratio: number | null }
  | { step: 'measuring'; done: number; total: number }
  | { step: 'done'; report: SpeedReport }
  | { step: 'failed'; left: boolean };

/** يشغّل محركين خاصين به ويغلقهما بعد القياس. لا يلمس المباراة ولا المحفوظ منها. */
export function useSpeedTest() {
  const [state, setState] = useState<SpeedState>({ step: 'idle' });
  const start = async () => {
    // الصفحة المخفية تبطئ المتصفح، فقياسها غير صحيح
    let left = false;
    const watch = () => {
      if (document.hidden) left = true;
    };
    document.addEventListener('visibilitychange', watch);
    const stockfish = new Stockfish();
    const maia = new Maia();
    try {
      setState({ step: 'loading', ratio: null });
      await stockfish.load();
      await maia.load((ratio) => setState({ step: 'loading', ratio }));
      const report = await measureSpeed(stockfish, maia, (done, total) =>
        setState({ step: 'measuring', done, total }),
      );
      setState(left ? { step: 'failed', left } : { step: 'done', report });
    } catch {
      setState({ step: 'failed', left });
    } finally {
      document.removeEventListener('visibilitychange', watch);
      stockfish.close();
      maia.close();
    }
  };
  return { state, start };
}
