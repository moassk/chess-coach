import { useState } from 'react';
import { Button } from '../components/Button';
import { CloseButton, TopBar } from '../components/TopBar';
import { copyText } from '../copyText';
import { counter } from '../format';
import { navigate } from '../router';
import { useMaiaLab, type LabResult, type LabState } from './useMaiaLab';
import './maia-lab.css';

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} ثانية`;
const milliseconds = (ms: number) => `${Math.round(ms)} مللي ثانية`;

function rowsOf(result: LabResult): [label: string, value: string][] {
  const { load } = result;
  return [
    [load.fromCache ? 'قراءة الملفات المحفوظة' : 'تحميل الملفات', seconds(load.downloadMs)],
    ['محفوظ على الجهاز', load.saved ? 'نعم' : 'لا'],
    ['تجهيز المحرك', seconds(load.setupMs)],
    ['أول نقلة', milliseconds(result.firstMs)],
    ['النقلة المعتادة', milliseconds(result.medianMs)],
    ['أبطأ نقلة', milliseconds(result.slowestMs)],
    ['نفس أعلى نقلة في الأصل', counter(result.sameTopMove, result.positions)],
    ['أكبر فرق عن الأصل', `${(result.largestDifference * 100).toFixed(2)}%`],
  ];
}

function statusText(state: LabState): string {
  switch (state.step) {
    case 'idle':
      return 'أول مرة ينزل حوالي 15 ميجا. بعدها يبقى على جهازك.';
    case 'loading':
      return state.ratio === null
        ? 'يجهّز المحرك'
        : `ينزّل المحرك ${Math.round(state.ratio * 100)}%`;
    case 'measuring':
      return `يقيس ${counter(state.done + 1, state.total)}`;
    case 'done':
      return 'انتهى القياس. اضغط «قِس مرة ثانية» وتشوف سرعته من جهازك بدون تحميل.';
    case 'failed':
      return `ما اشتغل المحرك: ${state.message}`;
  }
}

/** صفحة مؤقتة إلى نهاية الخطوة 2: تقيس Maia على الجهاز وتقارنه بالكود الأصلي. */
export function MaiaLabScreen() {
  const { state, start } = useMaiaLab();
  const [copied, setCopied] = useState(false);
  const busy = state.step === 'loading' || state.step === 'measuring';
  const rows = state.step === 'done' ? rowsOf(state.result) : [];

  const copy = async () => {
    const lines = [...rows.map((row) => row.join(': ')), navigator.userAgent];
    setCopied(await copyText(lines.join('\n')));
  };

  return (
    <main className="page">
      <TopBar
        title="قياس Maia"
        start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
      />
      <div className="lab">
        <p role="status">{statusText(state)}</p>
        {state.step === 'loading' && state.ratio !== null && (
          <progress className="lab-progress" max={1} value={state.ratio} aria-label="تقدم التحميل" />
        )}
        {rows.length > 0 && (
          <dl className="lab-rows">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="page-end lab-actions">
        {rows.length > 0 && <Button onClick={copy}>{copied ? 'تم النسخ' : 'نسخ النتيجة'}</Button>}
        <Button
          look="primary"
          disabled={busy}
          onClick={() => {
            setCopied(false);
            void start();
          }}
        >
          {state.step === 'idle' ? 'ابدأ القياس' : 'قِس مرة ثانية'}
        </Button>
      </div>
    </main>
  );
}
