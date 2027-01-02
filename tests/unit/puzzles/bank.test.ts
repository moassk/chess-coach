import { describe, expect, it } from 'vitest';
import rows from '../../../src/coach/puzzles/bank.json';
import { readPuzzle, solverOf, type PuzzleRow } from '../../../src/coach/puzzles/puzzle';
import { Game } from '../../../src/engine/game';

const BANK = (rows as unknown as PuzzleRow[]).map(readPuzzle);
const count = (test: (puzzle: (typeof BANK)[number]) => boolean) => BANK.filter(test).length;

describe('بنك الألغاز', () => {
  it('1500 بلا رقم ولا موقف مكرر، والأسهل أولًا', () => {
    expect(BANK).toHaveLength(1500);
    expect(new Set(BANK.map(({ id }) => id)).size).toBe(1500);
    expect(new Set(BANK.map(({ fen }) => fen.split(' ').slice(0, 4).join(' '))).size).toBe(1500);
    const ratings = BANK.map(({ rating }) => rating);
    expect([...ratings].sort((a, b) => a - b)).toEqual(ratings);
    expect([ratings[0], ratings.at(-1)]).toEqual([600, 1400]);
  });

  it('موزع بالتساوي على كل 100، وفي كل مستوى كل الأنواع واللونان', () => {
    for (let from = 600; from < 1400; from += 100) {
      const here = BANK.filter(({ rating }) => rating >= from && (rating < from + 100 || (from === 1300 && rating === 1400)));
      expect(here.length, String(from)).toBeGreaterThanOrEqual(187);
      expect(here.length, String(from)).toBeLessThanOrEqual(188);
      expect(new Set(here.map(({ theme }) => theme)).size).toBe(6);
      const white = here.filter((puzzle) => solverOf(puzzle) === 'w').length;
      expect(Math.abs(white - here.length / 2), String(from)).toBeLessThanOrEqual(8);
    }
  });

  it('حصص الأنواع قريبة من المطلوب', () => {
    const wanted = { mate: 35, hanging: 20, fork: 15, defence: 15, pin: 10, discovered: 5 };
    for (const [theme, share] of Object.entries(wanted)) {
      expect(Math.abs((count((puzzle) => puzzle.theme === theme) * 100) / 1500 - share), theme).toBeLessThanOrEqual(1.5);
    }
  });

  it('كل نقلات الحلول قانونية، وعددها 1 أو 3 أو 5، وكش المات ينتهي بكش مات', () => {
    for (const { id, fen, moves, theme } of BANK) {
      expect([1, 3, 5], id).toContain(moves.length);
      // Game يرمي خطأ عند أي نقلة غير قانونية، أو بعد نهاية المباراة
      const { fen: read } = new Game([], fen).position;
      expect(read.split(' ').slice(0, 3), id).toEqual(fen.split(' ').slice(0, 3));
      const { outcome } = new Game(moves, fen).position;
      if (theme === 'mate') expect(outcome?.reason, id).toBe('checkmate');
    }
  });
});
