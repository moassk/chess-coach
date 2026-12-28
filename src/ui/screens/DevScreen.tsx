import { hrefOf, navigate } from '../router';
import './dev.css';

/** صفحة التطوير فقط: روابط كل الشاشات والحالات. لا تدخل في نسخة البناء. */
const LINKS: { title: string; items: [text: string, path: string][] }[] = [
  {
    title: 'الشاشات',
    items: [
      ['أول دخول', '/welcome'],
      ['الرئيسية', '/'],
      ['لعب حر', '/play/free'],
      ['نهاية آخر مباراة', '/result'],
      ['تحليل آخر مباراة', '/review'],
      ['المدربين', '/coaches'],
      ['الإعدادات', '/settings'],
      ['قياس السرعة', '/speed'],
    ],
  },
  {
    title: 'شاشات ببيانات تجريبية',
    items: [
      ['نهاية مباراة المثال', '/dev/result'],
      ['اختبار المستوى', '/test'],
      ['مصنفة', '/play/rated'],
    ],
  },
  {
    title: 'التدريب',
    items: [
      ['سؤال المدرب', '/play/training'],
      ['بعد «ليش؟»', '/play/training?state=why'],
      ['بعد «وش أسوي؟»', '/play/training?state=think'],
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
