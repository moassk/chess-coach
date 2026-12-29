import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { pointsChangeText, pointsText, ratedGamesLeft, unsettledText } from '../../src/coach/rating';
import { closestMove, tableWindow } from '../../src/coach/review';
import { autoStrength, strengthText } from '../../src/coach/strength';
import { sampleGame } from '../../src/data/sampleGame';
import { pairMoves } from '../../src/engine/moveList';
import { toPgn } from '../../src/engine/pgn';
import { dateText } from '../../src/ui/format';

describe('قوة المدرب', () => {
  it('تلقائي هو أقرب 100 لنقاطك، بين 600 و1600', () => {
    expect(autoStrength(700)).toBe(700);
    expect(autoStrength(749)).toBe(700);
    expect(autoStrength(750)).toBe(800);
    expect(autoStrength(400)).toBe(600);
    expect(autoStrength(2100)).toBe(1600);
  });

  it('النص يبيّن الوضع', () => {
    expect(strengthText(700, true)).toBe('700 تلقائي');
    expect(strengthText(900, false)).toBe('900 يدوي');
  });
});

describe('النقاط المؤقتة', () => {
  it('علامة «؟» تختفي بعد 10 مباريات مصنفة', () => {
    expect(ratedGamesLeft(0)).toBe(10);
    expect(ratedGamesLeft(4)).toBe(6);
    expect(pointsText(700, 4)).toBe('700؟');
    expect(pointsText(700, 10)).toBe('700');
  });

  it('سطر النقاط في نهاية المصنفة', () => {
    expect(pointsChangeText({ before: 700, after: 742, n: 3 }, true)).toBe('نقاطك 742؟، زادت 42');
    expect(pointsChangeText({ before: 742, after: 724, n: 12 }, true)).toBe('نقاطك 724، نقصت 18');
    expect(pointsChangeText({ before: 700, after: 700, n: 11 }, false)).toBe('نقاطك بعدها 700، ما تغيّرت');
  });

  it('أول 10 مصنفات فقط: تنبيه أن الرقم يتحرك كثير', () => {
    const text = (n: number) => unsettledText({ before: 700, after: 582, n });
    expect([1, 9, 10].map(text)).toEqual(Array(3).fill('أول 10 مباريات رقمك يتحرك كثير'));
    expect(text(11)).toBeNull();
  });
});

describe('قائمة النقلات وPGN', () => {
  it('ترقيم الأزواج، والأسود فاضي إذا انتهت بنقلة الأبيض', () => {
    expect(pairMoves(['e4', 'e5', 'Nf3'])).toEqual([
      { n: 1, white: 'e4', black: 'e5' },
      { n: 2, white: 'Nf3', black: null },
    ]);
  });

  it('PGN للمباراة التجريبية كاملة، بالترويسة القياسية', () => {
    const pgn = toPgn({
      event: 'لعب حر',
      date: new Date(2026, 11, 7),
      white: 'أنت',
      black: 'أبو "صالح"',
      outcome: { winner: 'w', reason: 'checkmate' },
      ending: 'فزت بكش مات',
      sans: sampleGame.moves.map((move) => move.san),
    });
    expect(pgn.split('\n').slice(0, 9)).toEqual([
      '[Event "لعب حر"]',
      '[Site "?"]',
      '[Date "2026.12.07"]',
      '[Round "-"]',
      '[White "أنت"]',
      `[Black "أبو 'صالح'"]`,
      '[Result "1-0"]',
      '[Termination "فزت بكش مات"]',
      '',
    ]);
    expect(pgn).toContain('1. e4 e5 2. Nf3 Nc6');
    expect(pgn.trimEnd().endsWith('39. Re8# 1-0')).toBe(true);
    expect(Math.max(...pgn.split('\n').map((line) => line.length))).toBeLessThanOrEqual(80);
    // chess.js يقرأه ويوصل للمات نفسه
    const chess = new Chess();
    chess.loadPgn(pgn);
    expect(chess.isCheckmate()).toBe(true);
  });

  it('PGN: القوة والنقاط في WhiteElo وBlackElo، والغائب لا يُكتب', () => {
    const base = { event: 'لعب حر', date: null, white: 'أ', black: 'ب', ending: '', sans: ['e4'] };
    const outcome = { winner: null, reason: 'stalemate' } as const;
    const both = toPgn({ ...base, outcome, whiteElo: 742, blackElo: 700 });
    expect(both).toContain('[WhiteElo "742"]\n[BlackElo "700"]');
    const one = toPgn({ ...base, outcome, whiteElo: null, blackElo: 700 });
    expect(one).not.toContain('WhiteElo');
    expect(one).toContain('[BlackElo "700"]');
    const chess = new Chess();
    chess.loadPgn(both);
    expect(chess.getHeaders()).toMatchObject({ WhiteElo: '742', BlackElo: '700' });
  });

  it('PGN للخسارة والتعادل', () => {
    const base = { event: 'لعب حر', date: null, white: 'أ', black: 'ب', ending: '', sans: ['e4'] };
    const lost = toPgn({ ...base, outcome: { winner: 'b', reason: 'resignation' } });
    expect(lost).toContain('[Result "0-1"]');
    const draw = toPgn({ ...base, outcome: { winner: null, reason: 'stalemate' } });
    expect(draw).toContain('1. e4 1/2-1/2');
    expect(draw).toContain('[Date "????.??.??"]');
  });
});

describe('التنقل في التحليل', () => {
  const white = sampleGame.moves.filter((move) => move.side === 'w');
  const key = white.filter((move) => [13, 15, 20, 21, 23].includes(move.n));

  it('أقرب لحظة للنقلة الحالية', () => {
    expect(closestMove(key, 20).n).toBe(20);
    expect(closestMove(key, 39).n).toBe(23);
    expect(closestMove(key, 1).n).toBe(13);
  });

  it('جدول الكمبيوتر 8 نقلات، والنقلة 20 تعطي 16 إلى 23 مثل الصورة', () => {
    expect(tableWindow(20, 39)).toEqual([16, 23]);
    expect(tableWindow(1, 39)).toEqual([1, 8]);
    expect(tableWindow(39, 39)).toEqual([32, 39]);
    expect(tableWindow(3, 5)).toEqual([1, 5]);
  });
});

it('تاريخ المباراة: بلا سنة في السنة نفسها', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  expect(dateText('2026-12-25T09:00:00.000Z', now)).toBe('25 ديسمبر');
  expect(dateText('2025-01-07T09:00:00.000Z', now)).toBe('7 يناير 2025');
});
