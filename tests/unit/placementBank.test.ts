import { describe, expect, it } from 'vitest';
import bank from '../../src/coach/placement/bank.json';
import { explainItem, verdictOf } from '../../src/coach/placement/explain';
import {
  answerBenefit,
  answerGap,
  answerOf,
  CLEAR_GAP,
  isClear,
  skillAsked,
  type PlacementItem,
} from '../../src/coach/placement/item';
import { ITEMS_PER_SKILL, pickItems } from '../../src/coach/placement/pick';
import { Game } from '../../src/engine/game';
import { LEVELS } from '../../src/engine/maia/levels';
import { seededRandom } from '../../src/engine/pick';
import { Scene } from '../../src/engine/scene';

const ITEMS = bank as unknown as PlacementItem[];

describe('بنك المواقف', () => {
  it('120 موقفًا بلا تكرار: 45 حماية و45 تهديد و30 خطة', () => {
    const count = (skill: string) => ITEMS.filter((item) => item.skill === skill).length;
    expect([count('protect'), count('threats'), count('plan')]).toEqual([45, 45, 30]);
    expect(new Set(ITEMS.map(({ id }) => id)).size).toBe(120);
    expect(new Set(ITEMS.map(({ fen }) => fen.split(' ')[0])).size).toBe(120);
  });

  it.each(ITEMS.map((item) => [item.id, item] as const))('%s: قانوني، وجوابه واحد وواضح', (_, item) => {
    const { fen, last, lines, skill, solves } = item;
    const { legal, turn } = new Game([], fen).position;
    const answer = answerOf(item);
    expect(legal.map(({ uci }) => uci)).toContain(answer);
    // آخر نقلة للخصم وصلت فعلًا إلى مربعها
    expect(new Scene(fen).at(last.slice(2, 4))?.color).toBe(turn === 'w' ? 'b' : 'w');
    // ثاني أفضل نقلة أضعف بوضوح، والمهارة من الرقعة
    expect(answerGap(lines)).toBeGreaterThanOrEqual(CLEAR_GAP);
    expect(skillAsked(new Scene(fen), Number(fen.split(' ')[5]))).toBe(skill);
    expect(isClear(skill, fen, lines)).toBe(true);
    // ينشرح بنقلة أو نقلتين: الفائدة من الجواب نفسه، أو «يهدد» فتأتي في النقلة التي بعده
    expect(answerBenefit(skill, fen, lines)?.kind).toMatch(
      /^(saves|takes|stops-mate|threatens|castles|develops|open-file|protects|more-moves)$/,
    );
    // نسبة لكل قوة، والأقوى يحله أكثر
    expect(solves).toHaveLength(LEVELS.length);
    expect(Math.min(...solves)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...solves)).toBeLessThanOrEqual(1);
    expect((solves.at(-1) ?? 0) - (solves[0] ?? 1)).toBeGreaterThanOrEqual(0.15);
  });

  it('كل موقف له شرح بكلام المدرب: صح، وغلط، و«ما أدري»', { timeout: 180_000 }, () => {
    for (const item of ITEMS) {
      const { legal } = new Game([], item.fen).position;
      const wrong = legal.find(({ uci }) => uci !== answerOf(item))?.uci ?? null;
      for (const answer of [answerOf(item), wrong, null]) {
        const says = explainItem(item, answer, null);
        expect(says.length, item.id).toBeGreaterThan(0);
        expect(says.map(({ text }) => text).join(' ')).not.toMatch(/undefined|null|NaN/);
        const solved = verdictOf(item, answer) === 'right';
        expect(says.at(-1)?.text.startsWith('الأفضل كان')).toBe(!solved);
      }
    }
  });
});

describe('الجواب ياخذ قطعة بلا مقابل: يُذكر الأكل أولًا', () => {
  const texts = (id: string, solved: boolean) => {
    const item = ITEMS.find((one) => one.id === id);
    if (!item) throw new Error(id);
    return explainItem(item, solved ? answerOf(item) : null, null).at(-1)?.text;
  };

  it.each([
    // وزير ياخذ الوزير الذي يهدد بالمات. الأبيض ثم الأسود
    ['1400-1200-48-38', 'أخذت وزيري على h3 بلا مقابل، ووقفت كش المات اللي كنت أهدد فيه.', 'الأفضل كان الوزير إلى h3: ياخذ وزيري على h3 بلا مقابل، ويوقف كش المات.'],
    ['800-600-109-57', 'أخذت وزيري على g7 بلا مقابل، ووقفت كش المات اللي كنت أهدد فيه.', 'الأفضل كان الوزير إلى g7: ياخذ وزيري على g7 بلا مقابل، ويوقف كش المات.'],
    // يخسر القلعة بعده، والحساب له
    ['800-600-149-50', 'أخذت وزيري على e5، وتكسب في التبادل، ووقفت كش المات اللي كنت أهدد فيه.', 'الأفضل كان القلعة إلى e5: تاخذ وزيري على e5، وتكسب في التبادل، وتوقف كش المات.'],
    ['1400-1200-11-49', 'أخذت وزيري على e2، وتكسب في التبادل، وأنقذت وزيرك على h1 من التهديد.', 'الأفضل كان القلعة إلى e2: تاخذ وزيري على e2، وتكسب في التبادل، وتنقذ وزيرك على h1 من التهديد.'],
    // تبادل وزيرين متكافئ، وأكل بيدق: كما كانت
    ['1400-1200-122-48', 'وقفت كش المات اللي كنت أهدد فيه.', 'الأفضل كان الوزير إلى d5: يوقف كش المات.'],
    ['1200-1000-198-28', 'وقفت كش المات اللي كنت أهدد فيه.', 'الأفضل كان القلعة إلى e4: توقف كش المات.'],
  ])('%s', (id, praised, best) => {
    expect(texts(id, true)).toBe(praised);
    expect(texts(id, false)).toBe(best);
  });

  it('كل جواب في البنك ياخذ قطعة بلا أي رد: الجملة تقول «بلا مقابل» أول شيء', { timeout: 180_000 }, () => {
    let taken = 0;
    for (const item of ITEMS) {
      const [from, to] = [answerOf(item).slice(0, 2), answerOf(item).slice(2, 4)];
      const before = new Game([], item.fen).position;
      const target = new Scene(item.fen).captured(answerOf(item));
      const after = new Game([answerOf(item)], item.fen).position;
      const isFree = !after.legal.some(({ uci }) => uci.slice(2, 4) === to);
      if (!target || target.kind === 'p' || !isFree) continue;
      taken += 1;
      expect(before.legal.some(({ uci }) => uci.startsWith(from))).toBe(true);
      expect(texts(item.id, true), item.id).toMatch(new RegExp(`^أخذت \\S+ على ${target.square} بلا مقابل`));
      expect(texts(item.id, false), item.id).toMatch(new RegExp(`: [يت]اخذ \\S+ على ${target.square} بلا مقابل`));
    }
    expect(taken).toBeGreaterThanOrEqual(12);
  });
});

describe('مواقف اختبار واحد', () => {
  const random = () => seededRandom(5);

  it('ثلاثة وثلاثة واثنان، من الأسهل إلى الأصعب، والبذرة نفسها تعطي نفسها', () => {
    const items = pickItems(ITEMS, [], random());
    for (const [skill, count] of Object.entries(ITEMS_PER_SKILL)) {
      expect(items.filter((item) => item.skill === skill)).toHaveLength(count);
    }
    const ease = items.map(({ solves }) => solves.reduce((sum, p) => sum + p, 0));
    expect([...ease].sort((a, b) => b - a)).toEqual(ease);
    expect(pickItems(ITEMS, [], random())).toEqual(items);
  });

  it('15 اختبارًا بلا موقف مكرر، والسادس عشر يأخذ الأقدم', () => {
    const chance = random();
    const asked: string[] = [];
    for (let i = 0; i < 15; i += 1) asked.push(...pickItems(ITEMS, asked, chance).map(({ id }) => id));
    expect(new Set(asked).size).toBe(120);
    const again = pickItems(ITEMS, asked, chance).map(({ id }) => id);
    const oldest = new Set(asked.slice(0, 16));
    expect(again.filter((id) => oldest.has(id)).length).toBeGreaterThanOrEqual(6);
  });
});
