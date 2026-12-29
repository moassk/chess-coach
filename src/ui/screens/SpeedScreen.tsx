import { useState } from 'react';
import { LEVELS } from '../../engine/maia/levels';
import type { SpeedReport, Times } from '../../engine/speed';
import { Button } from '../components/Button';
import { CloseButton, TopBar } from '../components/TopBar';
import { copyText } from '../copyText';
import { counter } from '../format';
import { navigate } from '../router';
import { useSpeedTest, type SpeedState } from './useSpeedTest';
import './speed.css';

const milliseconds = (ms: number) => `${Math.round(ms)} مللي ثانية`;

type Row = [label: string, value: string];

const rowsOf = (times: Times): Row[] => [
  ['نصفها في', milliseconds(times.half)],
  ['95% منها في', milliseconds(times.most)],
  ['الأبطأ', milliseconds(times.slowest)],
  ['فوق نص ثانية', counter(times.overHalfSecond, times.count)],
  ['فوق ثانية', counter(times.overSecond, times.count)],
];

const sectionsOf = ({
  analysis,
  withReply,
  level,
}: SpeedReport): { title: string; rows: Row[] }[] => [
  { title: `التحليل وحده، ${analysis.count} موقف`, rows: rowsOf(analysis) },
  { title: `رد الخصم ثم التحليل، ${withReply.count} موقف`, rows: rowsOf(withReply) },
  {
    title: `قياس القوة، ${LEVELS.length} قوة لكل نقلة، ${level.count} نقلات`,
    rows: rowsOf(level).slice(0, 3),
  },
];

function statusText(state: SpeedState): string {
  switch (state.step) {
    case 'idle':
      return 'يقيس سرعة المحركين على جهازك. إذا ما لعبت من قبل ينزل حوالي 15 ميجا أول مرة. لا تطلع من الصفحة إلى أن ينتهي.';
    case 'loading':
      return state.ratio === null
        ? 'يجهّز المحركين'
        : `ينزّل المحركين ${Math.round(state.ratio * 100)}%`;
    case 'measuring':
      return `يقيس الموقف ${counter(state.done + 1, state.total)}`;
    case 'done':
      return 'انتهى القياس. صوّر الشاشة.';
    case 'failed':
      return state.left
        ? 'طلعت من الصفحة أثناء القياس، فالأرقام ما تنفع. قِس مرة ثانية.'
        : 'ما اشتغل المحركان. تأكد من النت وقِس مرة ثانية.';
  }
}

function progressOf(state: SpeedState): number | null {
  if (state.step === 'loading') return state.ratio;
  return state.step === 'measuring' ? state.done / state.total : null;
}

/** صفحة قياس مؤقتة، بلا رابط داخل التطبيق: /speed. لا تغيّر اللعب ولا المحفوظ. */
export function SpeedScreen() {
  const { state, start } = useSpeedTest();
  const [copied, setCopied] = useState(false);
  const busy = state.step === 'loading' || state.step === 'measuring';
  const sections = state.step === 'done' ? sectionsOf(state.report) : [];
  const progress = progressOf(state);

  const copy = async () => {
    const lines = sections.flatMap(({ title, rows }) => [title, ...rows.map((row) => row.join(': '))]);
    setCopied(await copyText([...lines, navigator.userAgent].join('\n')));
  };

  return (
    <main className="page">
      <TopBar
        title="قياس السرعة"
        start={<CloseButton label="خروج" onClick={() => navigate('/')} />}
      />
      <div className="speed">
        <p role="status">{statusText(state)}</p>
        {progress !== null && <progress max={1} value={progress} aria-label="التقدم" />}
        {sections.map(({ title, rows }) => (
          <section key={title}>
            <h2>{title}</h2>
            <dl>
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="page-end speed-actions">
        {sections.length > 0 && (
          <Button onClick={copy}>{copied ? 'تم النسخ' : 'نسخ الأرقام'}</Button>
        )}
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
