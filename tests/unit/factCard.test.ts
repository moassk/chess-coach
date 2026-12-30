import { describe, expect, it } from 'vitest';
import { factCard, TRIAL_FACT } from '../../src/coach/talk/factCard';
import type { TalkGame } from '../../src/coach/talk/game';
import type { GameRecord } from '../../src/data/records';
import { linesOf, USER_A, USER_B } from '../games';
import { talkGameWithout } from '../coach/talkGame';
import { cp, linesOf as written } from '../coach/lines';

const PROMPT = `اشرح لي هذا الموقف بالعامية السعودية في 4 سطور قصيرة: وش المشكلة، ووش الأفضل، وليش. سمِّ القطعة مع مربعها، مثل «حصانك على f6».
اعتمد على البطاقة تحت فقط. لا تحسب نقلات من عندك، وإذا المعلومة مو فيها قل: «ما هي في البطاقة».
`;
const games = new Map<GameRecord, TalkGame>();
const cardOf = (record: GameRecord, ply: number) => {
  const game = games.get(record) ?? talkGameWithout(record, linesOf(record));
  games.set(record, game);
  const moves = record.moves.slice(0, ply + 1);
  return factCard({ game, moves, tried: null, linesAt: (at) => game.lines[at], wide: null });
};

describe.each([
  ['بالأبيض', USER_B, 'الأبيض'],
  ['بالأسود', USER_A, 'الأسود'],
] as const)('كل بطاقة في مباراة كاملة %s', (_, record, color) => {
  it('تبدأ بالنص حرفيًا، وفيها الأقسام الستة، ولا اسم ولا نقاط', { timeout: 180_000 }, () => {
    for (const ply of record.moves.keys()) {
      const text = cardOf(record, ply);
      expect(text.startsWith(PROMPT)).toBe(true);
      const sections = text.split('\n').filter((line) => /^\d\) /.test(line));
      expect(sections.map((line) => line.charAt(0))).toEqual(['1', '2', '3', '4', '5', '6']);
      expect(text).toContain(`- لوني: ${color}`);
      expect(text).not.toMatch(/أبو صالح|نورة|نقاط|700|2026|undefined|NaN|null/);
      expect(text).not.toContain(TRIAL_FACT);
    }
  });
});

it('بطاقة 11.Ne4 في مباراة المستخدم الثانية', () => {
  const lines = cardOf(USER_B, 20).split('\n');
  expect(lines).toContain('- رقم النقلة: 11، والدور فيها: الأبيض (أنا)');
  expect(lines).toContain('- نقلتي: الحصان من c3 إلى e4');
  expect(lines).toContain('- تصنيفها: خطأ كبير');
  expect(lines).toContain('- فرصتي قبلها: 90%، وبعدها: 47%');
  expect(lines.find((line) => line.startsWith('- الأولى'))).toMatch(
    /^- الأولى \(أنا\): الفيل من h4 إلى f6 وياخذ الحصان على f6\. التقييم: \+[\d.]+\. التتمة: خصمي: .+ ← أنا: .+/,
  );
  expect(lines.find((line) => line.startsWith('- أقوى رد'))).toMatch(
    /^- أقوى رد على النقلة \(خصمي\): البيدق من d5 إلى e4 وياخذ الحصان على e4\./,
  );
  expect(lines).toContain(
    '- حصاني على e4: المهاجم: البيدق على d5 والحصان على f6. الحامي: لا أحد. نتيجة الأكل: يكسب خصمي 3.',
  );
  expect(lines.at(-1)).toMatch(/^- السبب المثبت من التطبيق \(الكلام موجّه لي\): «.*حصانك على e4.*»$/);
});

it('التجربة: تقولها، والنقلات وتقييمها وفرقها عن الأفضل', () => {
  const game = talkGameWithout(USER_B, linesOf(USER_B));
  const base = USER_B.moves.slice(0, 21);
  const lines: Record<number, ReturnType<typeof written>> = {
    22: written([cp(520), 'e4f6 d8f6']),
    23: written([cp(-400), 'd8f6 h4f6 g7f6']),
  };
  const card = (tried: string[]) =>
    factCard({
      game,
      moves: [...base, ...tried],
      tried: tried.length,
      linesAt: (at) => lines[at] ?? game.lines[at],
      wide: null,
    });
  const text = card(['e7g6', 'e4f6']);
  expect(text).toContain(TRIAL_FACT);
  expect(text).not.toContain('تصنيفها');
  expect(text).toContain('- 1 (خصمي): الحصان من e7 إلى g6. التقييم بعدها: +5.20. نقص فرصة صاحبها عن الأفضل: ');
  expect(text).toContain(
    '- 2 (أنا): الحصان من e4 إلى f6 وياخذ الحصان على f6، كش. التقييم بعدها: +4.00. نقص فرصة صاحبها عن الأفضل: هي الأفضل.',
  );
  expect(card([])).toContain('- ما جرّبت أي نقلة بعد.');
});
