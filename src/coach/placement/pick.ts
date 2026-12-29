import { SKILLS, type PlacementItem, type Skill } from './item';

/** كم موقفًا لكل مهارة في الاختبار. المجموع 8. */
export const ITEMS_PER_SKILL: Record<Skill, number> = { protect: 3, threats: 3, plan: 2 };
export const ITEM_COUNT = Object.values(ITEMS_PER_SKILL).reduce((sum, count) => sum + count, 0);

/** سهولة الموقف: نسبة من يحله من كل القوى. */
const ease = ({ solves }: PlacementItem) => solves.reduce((sum, p) => sum + p, 0);

/**
 * مواقف اختبار جديد: لم تُسأل في اختبار سابق ما دام في البنك غيرها، ثم الأقدم. من الأسهل إلى الأصعب.
 * asked: معرّفات ما سُئل من قبل، الأقدم أولًا.
 */
export function pickItems(
  bank: readonly PlacementItem[],
  asked: readonly string[],
  random: () => number,
): PlacementItem[] {
  const age = (id: string) => asked.lastIndexOf(id);
  return SKILLS.flatMap((skill) =>
    bank
      .filter((item) => item.skill === skill)
      .map((item) => ({ item, order: random() }))
      .sort((a, b) => age(a.item.id) - age(b.item.id) || a.order - b.order)
      .slice(0, ITEMS_PER_SKILL[skill])
      .map(({ item }) => item),
  ).sort((a, b) => ease(b) - ease(a));
}
