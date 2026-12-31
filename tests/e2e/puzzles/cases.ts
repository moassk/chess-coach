import type { Page } from '@playwright/test';
import { Game } from '../../../src/engine/game';
import { linesOf } from '../../games';
import type { ScreenCase } from '../screens';
import { A, button, C, fenAt, FOUR, practiced, shownPuzzle, solve, STALEMATE_PLY, tapMove, THREE, TWO, wrongAt } from './puzzles';

const hint = (page: Page) => button(page, 'لمّح لي').click();
const playing = (puzzle: (typeof FOUR)[number]) => ({
  path: '/puzzles/play',
  practice: [practiced(puzzle, { due: '2026-12-01', last: '2026-11-28' })],
  disabled: [],
  fits: true,
});
const start = linesOf(C)[STALEMATE_PLY] ?? [];

/** ينتظر اللغز المعروف بين الخمسة: ليس أولها دائمًا، فيحل ما قبله. */
const reach = (puzzle: (typeof FOUR)[number]) => async (page: Page) => {
  for (let i = 0; i < 5; i += 1) {
    await page.locator('.speech-text', { hasText: 'العب أقوى نقلة' }).waitFor();
    if ((await page.locator('.board').getAttribute('data-fen')) === fenAt(puzzle, 0)) return;
    const shown = await shownPuzzle(page);
    if (!shown) throw new Error('موقف ليس من البنك');
    await solve(page, shown);
    await button(page, 'التالي').click();
  }
};
const choices = { settings: { coachStops: 4, coachStyle: 'chatty' as const, confirmMove: false, coordinates: true } };

/** شاشات وحالات تضيفها جلسة claude/puzzles. يجمعها screens.ts، فتُصوَّر وتُفحص مع البقية على كل مقاس. */
export const PUZZLE_CASES: ScreenCase[] = [
  { name: '30-puzzle-ask', path: '/puzzles/play', disabled: [], fits: true, shows: '.speech-text:has-text("العب أقوى نقلة")' },
  {
    ...playing(TWO),
    choices,
    name: '30-puzzle-unguarded',
    prepare: async (page) => {
      await reach(TWO)(page);
      await button(page, 'القطع غير المحمية').click();
      await page.locator('.unguarded-note').waitFor();
    },
  },
  {
    ...playing(TWO),
    choices,
    name: '30-puzzle-hint',
    disabled: ['لمّح لي'],
    prepare: async (page) => {
      await reach(TWO)(page);
      await hint(page);
      await hint(page);
      await page.locator('.square--hint').waitFor();
    },
  },
  {
    ...playing(THREE),
    choices,
    name: '30-puzzle-solved',
    prepare: async (page) => {
      await reach(THREE)(page);
      await solve(page, THREE);
      await page.locator('.speech-text', { hasText: 'صح عليك' }).waitFor();
    },
  },
  {
    ...playing(TWO),
    choices,
    name: '30-puzzle-answer',
    prepare: async (page) => {
      await reach(TWO)(page);
      const [first, second] = [wrongAt(TWO, 0), wrongAt(TWO, 0, 5)];
      await tapMove(page, first);
      await page.locator('.drill-note').waitFor();
      await tapMove(page, second);
      await button(page, 'ورّني وش يصير').waitFor();
    },
  },
  { name: '31-wins-ready', path: '/puzzles?tab=wins', games: [A, C], disabled: [], shows: 'button:has-text("كمّلها")' },
  { name: '31-win-start', path: '/puzzles/win', games: [C], disabled: [], fits: true, shows: '.speech-text:has-text("زيادة")' },
  {
    name: '31-win-lost',
    path: '/puzzles/win',
    games: [C],
    choices,
    disabled: [],
    fits: true,
    opponent: { probes: { [new Game(C.moves.slice(0, STALEMATE_PLY)).position.fen]: start } },
    prepare: async (page) => {
      await page.locator('.speech-text', { hasText: 'زيادة' }).waitFor();
      await tapMove(page, 'f2g3');
      await button(page, 'أعد من هنا').waitFor();
    },
  },
];
