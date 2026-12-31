import { MODES, SLOTS } from '../../data/modes';
import { hrefOf, navigate } from '../router';
import './dev.css';

/** صفحة التطوير فقط: روابط كل الشاشات والحالات. لا تدخل في نسخة البناء. */
const LINKS: { title: string; items: [text: string, path: string][] }[] = [
  {
    title: 'الشاشات',
    items: [
      ['أول دخول', '/welcome'],
      ['الرئيسية', '/'],
      ...Object.values(SLOTS).map(({ name, path }): [string, string] => [name, path]),
      ...Object.values(MODES).map(({ name, path }): [string, string] => [`مباراة ${name}`, path]),
      ['لغز', '/puzzles/play'],
      ['كمّل الفوز', '/puzzles/win'],
      ['تعلّم الافتتاحيات', '/openings'],
      ['خط الافتتاحية', '/openings/learn'],
      ['اختبار المستوى', '/test'],
      ['نهاية آخر مباراة', '/result'],
      ['مناقشة آخر مباراة', '/review'],
      ['مبارياتي', '/games'],
      ['درّبني على غلطاتي', '/drills'],
      ['المدربين', '/coaches'],
      ['الإعدادات', '/settings'],
      ['قياس السرعة', '/speed'],
    ],
  },
  {
    title: 'شاشات ببيانات تجريبية',
    items: [
      ['نهاية مباراة المثال', '/dev/result'],
    ],
  },
  {
    title: 'تحليل مباراة المثال',
    items: [
      ['أهم اللحظات، بشرح مكتوب', '/dev/review'],
      ['لحظة بدون شرح', '/dev/review?move=13'],
      ['أفضل نقلة لعبتها', '/dev/review?move=23'],
      ['كل النقلات', '/dev/review?view=all'],
      ['أول نقلة', '/dev/review?view=all&move=1'],
      ['آخر نقلة', '/dev/review?view=all&move=39'],
    ],
  },
];

export function DevScreen() {
  return (
    <main className="page dev">
      <h1>صفحة التطوير</h1>
      {LINKS.map(({ title, items }) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul>
            {items.map(([text, path]) => (
              <li key={path}>
                <a
                  href={hrefOf(path)}
                  onClick={(event) => {
                    event.preventDefault();
                    navigate(path);
                  }}
                >
                  {text}
                  <span dir="ltr">{path}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
