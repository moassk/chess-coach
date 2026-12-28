import { beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../../src/engine/game';
import { ANALYSIS_LIMIT, parseInfo, WIDE_LIMIT } from '../../src/engine/stockfish/lines';
import { UciEngine } from '../../src/engine/stockfish/uci';
import { loadStockfish } from '../engine/stockfish';

describe('قراءة سطور المحرك', () => {
  it('التقييم والترتيب والخط', () => {
    const text =
      'info depth 12 seldepth 13 multipv 2 score cp -90 nodes 79805 nps 1 hashfull 24 time 191 pv h5e2 b8c6 g1f3';
    expect(parseInfo(text)).toEqual({
      rank: 2,
      line: { score: { cp: -90 }, pv: ['h5e2', 'b8c6', 'g1f3'] },
    });
    expect(parseInfo('info depth 5 multipv 1 score mate -2 nodes 1 time 1 pv g8h8 f7f8')).toEqual({
      rank: 1,
      line: { score: { mate: -2 }, pv: ['g8h8', 'f7f8'] },
    });
  });

  it('السطور الأخرى والحدود المؤقتة تُهمل', () => {
    for (const text of [
      'info string NNUE evaluation using nn.nnue',
      'info depth 12 currmove e2e4 currmovenumber 1',
      'info depth 0 score mate 0',
      'info depth 9 multipv 1 score cp 30 lowerbound nodes 1 pv e2e4',
      'bestmove e2e4 ponder e7e5',
    ]) {
      expect(parseInfo(text)).toBeNull();
    }
  });

  it('الخط يُقص إلى 10 نقلات', () => {
    const pv = Array.from({ length: 25 }, () => 'e2e4').join(' ');
    expect(parseInfo(`info depth 12 multipv 1 score cp 1 pv ${pv}`)?.line.pv).toHaveLength(10);
  });
});

describe('الإيقاف، بمحرك مكتوب', () => {
  it('stop أثناء البحث يرجع null، والموقف التالي سليم', async () => {
    const sent: string[] = [];
    const engine = new UciEngine((command) => {
      sent.push(command);
      queueMicrotask(() => {
        if (command === 'isready') engine.receive('readyok');
        if (command === 'stop') engine.receive('bestmove e2e4');
      });
    });
    const first = engine.analyze([]);
    await new Promise((done) => setTimeout(done, 5));
    expect(sent.at(-1)).toBe(`go depth ${ANALYSIS_LIMIT.depth}`);
    engine.stop();
    expect(await first).toBeNull();

    const second = engine.analyze(['e2e4']);
    await new Promise((done) => setTimeout(done, 5));
    expect(sent.at(-2)).toBe('position startpos moves e2e4');
    engine.receive('info depth 12 multipv 1 score cp -20 pv e7e5 g1f3');
    engine.receive('bestmove e7e5');
    expect(await second).toEqual([{ score: { cp: -20 }, pv: ['e7e5', 'g1f3'] }]);
  });
});

describe('Stockfish الحقيقي', () => {
  let engine: UciEngine;
  beforeAll(async () => {
    engine = await loadStockfish();
  }, 30_000);

  it('أفضل نقلتين، من جهة صاحب الدور', async () => {
    // الأسود يدافع عن بيدق f7: الوزير h5 يهدد Qxf7#
    const lines = await engine.analyze(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6']);
    expect(lines).toHaveLength(2);
    expect(lines?.[0]).toMatchObject({ score: { mate: 1 }, pv: ['h5f7'] });
    const [second] = lines?.slice(1) ?? [];
    expect(second?.pv[0]).not.toBe('h5f7');
  });

  it('موقف مباشر بعدد نقلات مختلف، ولا يغيّر جواب المباراة بعده', async () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const before = await engine.analyze(moves);
    const { fen } = new Game(moves).position;
    expect(await engine.probe(fen)).toEqual(before);
    const wide = await engine.probe(fen, WIDE_LIMIT);
    expect(new Set(wide?.map(({ pv }) => pv[0])).size).toBe(WIDE_LIMIT.lines);
    expect(await engine.analyze(moves)).toEqual(before);
  });

  it('بعد كش المات لا توجد نقلات', async () => {
    expect(await engine.analyze(['f2f3', 'e7e5', 'g2g4', 'd8h4'])).toEqual([]);
  });

  it('نقلة قانونية واحدة تعطي خطًا واحدًا', async () => {
    // كش من الوزير على h5، والرد الوحيد g7g6
    const lines = await engine.analyze(['e2e4', 'f7f5', 'd1h5']);
    expect(lines).toHaveLength(1);
    expect(lines?.[0]?.pv[0]).toBe('g7g6');
  });

  it('نفس الموقف يعطي نفس الجواب بعد مواقف مختلفة', async () => {
    const moves = ['d2d4', 'd7d5', 'c2c4'];
    const first = await engine.analyze(moves);
    await engine.analyze(['e2e4', 'c7c5', 'g1f3']);
    await engine.analyze([...moves, 'd5c4']);
    expect(await engine.analyze(moves)).toEqual(first);
  });
});
