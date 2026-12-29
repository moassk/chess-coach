import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ReviewedMove } from '../../src/coach/gameReview';
import { SKILLS } from '../../src/coach/placement/item';
import { BASELINE } from '../../src/coach/skillBaseline';
import { gameSkills, skillLevel, type GameSkills, type SkillEvidence } from '../../src/coach/skills';
import { seededRandom } from '../../src/engine/pick';
import { baselineOf, type SkillResult } from '../../tools/placement/skillStats';

const RESULTS = readFileSync('tools/placement/results/skills.jsonl', 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as SkillResult);

describe('ما تقوله مباراة عن مهاراتك', () => {
  const move = (n: number, kind: string | null, loss = 12) =>
    ({
      n,
      loss,
      label: loss >= 10 ? 'mistake' : loss >= 5 ? 'weak' : 'good',
      explanation: kind && { kind, text: '', focus: [] },
    }) as unknown as ReviewedMove;

  it('الأخطاء بأسبابها المثبتة، والوسط من النقلة 10 إلى 25', () => {
    const skills = gameSkills([
      move(3, 'hung-piece'),
      move(9, 'lost-pawn', 6),
      move(10, 'allowed-fork'),
      move(11, null, 1),
      move(12, 'reply'),
      move(25, null, 0),
      move(26, 'ignored-mate'),
      move(27, 'missed-capture'),
    ]);
    expect(skills).toEqual({ protect: 2, threats: 2, plan: { good: 2, total: 4 } });
  });
});

const game = (change: Partial<GameSkills> = {}): GameSkills => ({
  protect: 1,
  threats: 0,
  plan: { good: 10, total: 14 },
  ...change,
});
const evidence = (change: Partial<SkillEvidence> = {}): SkillEvidence => ({
  strength: 800,
  games: [],
  questions: [],
  positions: [],
  ...change,
});

describe('مستوى المهارة', () => {
  it('بلا بيانات، أو بعد الاختبار وحده: لا حكم، مهما كانت الأجوبة', () => {
    expect(skillLevel('protect', evidence())).toBe('unknown');
    for (const [right, solves] of [[true, 0.2], [true, 0.6], [false, 0.6], [false, 0.95]] as const) {
      const positions = SKILLS.flatMap((skill) =>
        Array.from({ length: skill === 'plan' ? 2 : 3 }, () => ({ skill, right, solves })),
      );
      for (const games of [[], [game()], [game(), game()]]) {
        for (const skill of SKILLS) {
          expect(skillLevel(skill, evidence({ positions, games }))).toBe('unknown');
        }
      }
    }
  });

  it('يترك قطعه أكثر بكثير من لاعب بقوته: ضعيف. ولا يتركها أبدًا: زين. ومثله: متوسط', () => {
    const of = (protect: number) =>
      skillLevel('protect', evidence({ games: Array.from({ length: 12 }, () => game({ protect })) }));
    expect([of(4), of(1), of(0)]).toEqual(['weak', 'fair', 'good']);
  });

  it('الوسط: نسبة النقلات الجيدة، لا عددها', () => {
    const of = (good: number, total: number) =>
      skillLevel('plan', evidence({ games: Array.from({ length: 10 }, () => game({ plan: { good, total } })) }));
    expect(of(3, 14)).toBe('weak');
    expect(of(14, 14)).toBe('good');
  });

  it('أسئلة التهديد في التدريب تكمّل المباريات', () => {
    const wrong = evidence({ questions: Array.from({ length: 20 }, () => false) });
    expect(skillLevel('threats', wrong)).toBe('weak');
    expect(skillLevel('protect', wrong)).toBe('unknown');
  });
});

describe('على لاعبين آليين مهاراتهم متساوية', () => {
  it('المتوقع من كل قوة محسوب من نتائج القياس', () => {
    const measured = baselineOf(RESULTS);
    for (const [skill, values] of Object.entries(measured)) {
      for (const [name, value] of Object.entries(values)) {
        const saved = (BASELINE as unknown as Record<string, Record<string, number>>)[skill]?.[name];
        expect(saved, `${skill}.${name}`).toBeCloseTo(value, 2);
      }
    }
  });

  /** لاعبون آليون بقوة واحدة ومباريات عشوائية منها. نسبة من طلعت له مهارة «ضعيفة». */
  function flagged(games: number, players = 600) {
    const random = seededRandom(games);
    const strengths = [...new Set(RESULTS.map(({ strength }) => strength))];
    let weak = 0;
    for (let i = 0; i < players; i += 1) {
      const strength = strengths[i % strengths.length] ?? 600;
      const own = RESULTS.filter((one) => one.strength === strength);
      const played = Array.from({ length: games }, () => own[Math.floor(random() * own.length)] as SkillResult);
      const positions = SKILLS.flatMap((skill) =>
        Array.from({ length: skill === 'plan' ? 2 : 3 }, () => ({ skill, right: random() < 0.6, solves: 0.6 })),
      );
      const all = evidence({ strength, games: played, positions });
      if (SKILLS.some((skill) => skillLevel(skill, all) === 'weak')) weak += 1;
    }
    return weak / players;
  }

  it.each([0, 3, 5, 10, 20])('شرط القبول: بعد %i مباراة، «ضعيف» بالصدفة في 1 من 10 أو أقل', (games) => {
    expect(flagged(games)).toBeLessThanOrEqual(0.1);
  });
});
