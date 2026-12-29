import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Say } from '../../../coach/talk/game';

/** ينضاف لآخر سطر إذا بقي كلام، ومحسوب من السطرين. القياس بأطولهما، ومعه هامش وزن الخط. */
const MORE = 'المزيد';
const FROM_START = 'من أوله';
const ROOM = `${FROM_START}..`;

export interface TalkPages {
  /** ما يُعرض الآن: جملة أو أكثر، كلها في سطرين */
  shown: readonly Say[];
  /** يعرض الباقي في المكان نفسه، وبعد آخره يرجع لأوله. null: كله ظاهر */
  turn: (() => void) | null;
  isLast: boolean;
  /** يقيس كم جملة يكفيها السطران */
  measure: RefObject<HTMLSpanElement | null>;
}

const textOf = (says: readonly Say[]) => says.map(({ text }) => text).join(' ');

/** تقسيم كلام معيّن: كل صفحة أرقام جملها. at الصفحة المعروضة. */
interface Split {
  key: string;
  pages: readonly number[][];
  at: number;
}

/**
 * يقسم الكلام على صفحات، كل صفحة سطران أو أقل، بأكبر عدد من الجمل. الجملة نفسها لا تنقسم.
 * يُقاس من جديد إذا تغيّر العرض أو وصل الخط. التقسيم مربوط بكلامه، فلا يُعرض كلام قديم أبدًا.
 * isShown: TalkText على الشاشة، فيُقاس عليه.
 */
export function useTalkPages(says: readonly Say[], isShown: boolean): TalkPages {
  const measure = useRef<HTMLSpanElement>(null);
  const key = textOf(says);
  const [split, setSplit] = useState<Split>({ key: '', pages: [], at: 0 });
  // قبل القياس: جملة في كل صفحة
  const { pages, at } = split.key === key ? split : { pages: says.map((_, i) => [i]), at: 0 };

  useLayoutEffect(() => {
    const box = measure.current;
    if (!box) return;
    const partOf = (page: readonly number[]) => textOf(page.flatMap((i) => says[i] ?? []));
    const fits = (page: readonly number[], hasMore: boolean) => {
      box.textContent = hasMore ? `${partOf(page)} ${ROOM}` : partOf(page);
      const { lineHeight } = getComputedStyle(box);
      return box.getBoundingClientRect().height <= parseFloat(lineHeight) * 2 + 2;
    };
    const measureAll = () => {
      const all = [...says.keys()];
      const next: number[][] = fits(all, false) ? [all] : [];
      if (next.length === 0) {
        for (const i of all) {
          const last = next[next.length - 1];
          if (last && fits([...last, i], true)) last.push(i);
          else next.push([i]);
        }
      }
      box.textContent = '';
      setSplit((now) =>
        now.key === key && String(now.pages) === String(next) && now.pages.length === next.length
          ? now
          : { key, pages: next, at: 0 },
      );
    };
    measureAll();
    const observer = new ResizeObserver(measureAll);
    if (box.parentElement) observer.observe(box.parentElement);
    void document.fonts.ready.then(measureAll);
    return () => observer.disconnect();
  }, [key, isShown]);

  const index = Math.min(at, pages.length - 1);
  return {
    shown: (pages[index] ?? []).flatMap((i) => says[i] ?? []),
    turn: pages.length > 1 ? () => setSplit({ key, pages, at: (index + 1) % pages.length }) : null,
    isLast: index === pages.length - 1,
    measure,
  };
}

/** كلام المدرب في سطرين. إذا بقي منه شيء فالضغط عليه يعرض الباقي مكانه. */
export function TalkText({ pages }: { pages: TalkPages }) {
  const { shown, turn, isLast, measure } = pages;
  const more = isLast ? FROM_START : MORE;
  return (
    <div className="talk-text">
      <p>
        {textOf(shown)}
        {turn && (
          <span className="talk-more" aria-hidden="true">
            {' '}
            {more}
          </span>
        )}
      </p>
      {turn && <button type="button" className="talk-turn" aria-label={more} onClick={turn} />}
      <span className="talk-measure" ref={measure} aria-hidden="true" />
    </div>
  );
}
