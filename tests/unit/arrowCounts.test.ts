import { describe, expect, it } from 'vitest';
import { parseFen, squarePosition } from '../../src/engine/fen';
import { seededRandom } from '../../src/engine/pick';
import { arrowCounts, type DrawnArrow } from '../../src/ui/board/arrowCounts';

/** موقف الصورة 16: e4 فاضي، ويوصله حصانك وبيدقه وحصانه. */
const DESIGN = 'r1bq1rk1/pp2npp1/2p2n1p/3p4/1Q1P3B/2N2N2/PPP2PPP/R3KB1R b KQ - 1 10';
const arrow = (move: string, kind: DrawnArrow['kind']): DrawnArrow => ({
  from: move.slice(0, 2),
  to: move.slice(2, 4),
  kind,
});
const E4 = [arrow('c3e4', 'mine'), arrow('d5e4', 'his'), arrow('f6e4', 'his')];

describe('عدد الأسهم على مربع', () => {
  it('«1 : 2» كما في الصورة 16: لي ثم له، ويمين المربع', () => {
    expect(arrowCounts(E4, DESIGN, false)).toEqual([{ square: 'e4', mine: 1, his: 2, at: 'f4' }]);
  });

  it('الرقعة مقلوبة: يمينه على الشاشة هو d4، وعليه بيدق، فيساره f4', () => {
    expect(arrowCounts(E4, DESIGN, true)[0]).toMatchObject({ at: 'f4' });
    const empty = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    const two = [arrow('e1e4', 'mine'), arrow('e8e4', 'his')];
    expect(arrowCounts(two, empty, false)[0]?.at).toBe('f4');
    expect(arrowCounts(two, empty, true)[0]?.at).toBe('d4');
  });

  it('سهم واحد بلا عدد، والأصفر لا يُحسب لأحد', () => {
    expect(arrowCounts([arrow('c3e4', 'mine')], DESIGN, false)).toEqual([]);
    expect(arrowCounts([arrow('c3e4', 'mine'), arrow('e5e4', 'empty')], DESIGN, false)).toEqual([]);
    expect(arrowCounts([...E4, arrow('e5e4', 'empty')], DESIGN, false)[0]).toMatchObject({ mine: 1, his: 2 });
  });

  it('أي مواقف وأي أسهم: مربع فاضي داخل الرقعة، ولا عددان في مربع، ولا على مربع مقصود', () => {
    const random = seededRandom(11);
    const names = parseFen(DESIGN).map(({ name }) => name);
    const pick = () => names[Math.floor(random() * 64)] as string;
    for (let round = 0; round < 300; round += 1) {
      const board = Array.from({ length: 8 }, () =>
        Array.from({ length: 8 }, () => (random() < 0.5 ? 'pnbrqPNBRQ'.charAt(Math.floor(random() * 10)) : '1')).join(''),
      ).join('/');
      const fen = `${board} w - - 0 1`;
      const occupied = new Set(parseFen(fen).filter(({ piece }) => piece).map(({ name }) => name));
      const targets = [pick(), pick(), pick()];
      const arrows = Array.from({ length: 9 }, (_, i): DrawnArrow => {
        const to = targets[i % 3] as string;
        let from = pick();
        while (from === to) from = pick();
        return { from, to, kind: random() < 0.5 ? 'mine' : 'his' };
      });
      const counts = arrowCounts(arrows, fen, round % 2 === 0);
      expect(counts).toHaveLength(new Set(targets).size);
      expect(new Set(counts.map(({ at }) => at)).size).toBe(counts.length);
      for (const { square, mine, his, at } of counts) {
        expect(occupied.has(at), `${fen} ${at}`).toBe(false);
        expect(targets).not.toContain(at);
        const { file, row } = squarePosition(at);
        expect(Math.min(file, row)).toBeGreaterThanOrEqual(0);
        expect(Math.max(file, row)).toBeLessThanOrEqual(7);
        expect(mine + his).toBe(arrows.filter(({ to }) => to === square).length);
      }
    }
  });
});
