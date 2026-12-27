import { expect, it } from 'vitest';
import { KIWIPETE, perft } from '../perft';

it('Kiwipete عمق 3 عبر Game كامل: 97862', { timeout: 60_000 }, () => {
  expect(perft(KIWIPETE, 3)).toBe(97862);
});
