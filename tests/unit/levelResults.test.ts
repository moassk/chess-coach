import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CALIBRATION } from '../../src/coach/placement/level';
import { calibrate, levelErrors, type LevelResult } from '../../tools/placement/levelStats';

/** لاعبون آليون أخذوا الاختبار كاملًا بكود التطبيق: npm run placement:level */
const RESULTS = readFileSync('tools/placement/results/level.jsonl', 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as LevelResult);
const setOf = (set: LevelResult['set']) => RESULTS.filter((result) => result.set === set);

it('180 لاعبًا للمعايرة و180 جددًا للفحص، ولا لاعب مشترك', () => {
  for (const set of ['calibration', 'test'] as const) {
    const own = setOf(set);
    expect(own).toHaveLength(180);
    for (const strength of [600, 800, 1000, 1200, 1400, 1600]) {
      expect(own.filter((one) => one.strength === strength)).toHaveLength(30);
    }
  }
  expect(new Set(RESULTS.map(({ seed }) => seed)).size).toBe(360);
});

it('خط المعايرة في الكود محسوب من لاعبي المعايرة وحدهم', () => {
  const { base, slope } = calibrate(setOf('calibration'));
  expect(CALIBRATION.base).toBeCloseTo(base, 0);
  expect(CALIBRATION.slope).toBeCloseTo(slope, 3);
});

it('شرط القبول: متوسط خطأ «8 مواقف + 20 نقلة» على الجدد 130 أو أقل', () => {
  const { mean, insideMargin } = levelErrors(setOf('test'));
  expect(mean).toBeLessThanOrEqual(130);
  // الهامش صادق: الحقيقة داخله في حوالي ثلثي اللاعبين
  expect(insideMargin).toBeGreaterThan(0.6);
  expect(insideMargin).toBeLessThan(0.8);
});
