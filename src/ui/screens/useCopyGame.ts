import { useState } from 'react';
import { copyText } from '../copyText';

/** زر «نسخ المباراة»: نصه يتغيّر لحظة بعد النسخ، عشان تعرف إنه نجح. */
export function useCopyGame(pgn: string) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    setStatus((await copyText(pgn)) ? 'copied' : 'failed');
    window.setTimeout(() => setStatus('idle'), 2000);
  };
  const text = { idle: 'نسخ المباراة', copied: 'تم النسخ', failed: 'ما انتسخت' }[status];
  return { copy, text };
}
