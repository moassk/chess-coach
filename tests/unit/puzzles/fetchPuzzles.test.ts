import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../../../src/engine/game';
// @ts-expect-error ملف mjs واحد بلا أنواع، لأنه يعمل وحده خارج المشروع
import { applyMove, Picker, readLine } from '../../../tools/puzzles/fetchPuzzles.mjs';

/** السكربت على ملف صغير نصنعه هنا، مضغوط بإطارات كثيرة كملف الموقع. لا إنترنت. */
const SCRIPT = 'tools/puzzles/fetchPuzzles.mjs';
const HEADER = 'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags';
const THEMES = ['mateIn1', 'mateIn2', 'mateIn3', 'hangingPiece', 'fork', 'defensiveMove', 'pin', 'discoveredAttack'];
const LINE = 'abc,8/8/8/8/8/8/4k3/K6R w - - 0 1,h1h2 e2e3,900,80,90,1000,fork short,url,';
const { zstdCompressSync } = zlib;

/** 4000 لغز بمواقف مختلفة: ملكان وقلعة وبيادق. */
function csv(): string {
  const lines = [HEADER];
  for (let i = 0; i < 4000; i += 1) {
    const turn = i % 2 === 0 ? 'w' : 'b';
    const pawns = [...i.toString(2).padStart(12, '0')].map((bit) => (bit === '1' ? 'p' : 'P'));
    const row = (from: number) => `1${pawns.slice(from, from + 6).join('')}1`;
    const fen = `k6r/8/${row(0)}/8/8/${row(6)}/8/K6R ${turn} - - 0 20`;
    const [theme] = THEMES.slice(Math.floor(i / 2) % 8);
    const moves = turn === 'w' ? 'h1h2 h8h7' : 'h8h7 h1h2';
    lines.push(`p${i},${fen},${moves},${600 + ((i * 37) % 801)},75,95,5000,${theme} short,https://lichess.org/x,`);
  }
  return `${lines.join('\n')}\n`;
}

/** إطار يُتخطى قبل كل إطار، كما في ملف الموقع. */
function framed(text: string, size = 20_000): Buffer {
  const bytes = Buffer.from(text);
  const parts: Buffer[] = [];
  for (let at = 0; at < bytes.length; at += size) {
    const frame = zstdCompressSync(bytes.subarray(at, at + size));
    const skip = Buffer.from([0x50, 0x2a, 0x4d, 0x18, 4, 0, 0, 0, 0, 0, 0, 0]);
    skip.writeUInt32LE(frame.length, 8);
    parts.push(skip, frame);
  }
  return Buffer.concat(parts);
}

const run = (args: string[], node: string[] = []) =>
  new Promise<{ code: number; out: string; error: string }>((resolve) => {
    execFile(process.execPath, [...node, SCRIPT, ...args], (failure, out, error) =>
      resolve({ code: failure ? Number(failure.code) : 0, out, error }),
    );
  });

describe('النقلة الأولى على FEN', () => {
  const same = (fen: string, uci: string) => {
    const mine = (applyMove(fen, uci) as string).split(' ');
    const real = new Game([uci], fen).position.fen.split(' ');
    // المرور: chess.js يكتبه فقط إذا كان قانونيًا فعلًا، والسكربت إذا كان بيدق جنبه
    if (real[3] === '-') mine[3] = '-';
    expect(mine.join(' ')).toBe(real.join(' '));
  };
  it.each([
    ['تبييت أبيض قصير', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 3 9', 'e1g1'],
    ['تبييت أبيض طويل', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 3 9', 'e1c1'],
    ['تبييت أسود قصير', 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 3 9', 'e8g8'],
    ['تبييت أسود طويل', 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 3 9', 'e8c8'],
    ['قلعة تأكل قلعة في زاويتها', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 3 9', 'h1h8'],
    ['أخذ بالمرور أبيض', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 9', 'e5d6'],
    ['أخذ بالمرور أسود', '4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 9', 'd4e3'],
    ['بيدق نقلتين وجنبه خصم', '4k3/8/8/8/3p4/8/4P3/4K3 w - - 5 9', 'e2e4'],
    ['ترقية بأكل', '1r2k3/P7/8/8/8/8/8/4K3 w - - 5 9', 'a7b8n'],
    ['ترقية الأسود', '4k3/8/8/8/8/8/p7/4K3 b - - 5 9', 'a2a1q'],
  ])('%s', (_, fen, uci) => same(fen, uci));

  it('كل نقلات مواقف متنوعة تطابق قوانين اللعبة', () => {
    for (const fen of [
      'r3k2r/pp1bqppp/2n1pn2/2pp4/1bPP4/2NBPN2/PP1BQPPP/R3K2R w KQkq - 4 10',
      'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 b kq - 0 1',
    ]) {
      for (const { uci } of new Game([], fen).position.legal) same(fen, uci);
    }
  });
});

describe('التصفية', () => {
  const change = (at: number, value: string) => LINE.split(',').map((cell, i) => (i === at ? value : cell)).join(',');
  it('تقبل الحدود نفسها، وترفض ما بعدها', () => {
    expect(readLine(LINE)).toMatchObject({ id: 'abc', theme: 'fork', rating: 900 });
    for (const [at, ok, bad] of [
      [3, '600', '599'],
      [3, '1400', '1401'],
      [4, '90', '91'],
      [5, '85', '84'],
      [6, '500', '499'],
      [2, 'a a a a a a', 'a a a a a a a a'],
      [7, 'pin long', 'endgame long'],
    ] as const) {
      expect(readLine(change(at, ok)), `${at} ${ok}`).not.toBeNull();
      expect(readLine(change(at, bad)), `${at} ${bad}`).toBeNull();
    }
  });
  it('كش المات يسبق غيره، ثم الأندر', () => {
    expect(readLine(change(7, 'fork mateIn2'))).toMatchObject({ theme: 'mate' });
    expect(readLine(change(7, 'fork hangingPiece discoveredAttack'))).toMatchObject({ theme: 'discovered' });
  });
  it('موقف مكرر برقمين يدخل مرة', () => {
    const picker = new Picker();
    for (const id of ['one', 'two']) picker.add(change(0, id));
    expect(picker.pick()).toHaveLength(1);
  });
});

describe.skipIf(!zstdCompressSync)('السكربت كاملًا', () => {
  let folder = '';
  let server: Server;
  let site = '';
  const file = (name: string) => join(folder, name);
  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'puzzles-'));
    const whole = framed(csv());
    writeFileSync(file('small.csv.zst'), whole);
    writeFileSync(file('one-frame.csv.zst'), zstdCompressSync(Buffer.from(csv())));
    writeFileSync(file('cut.csv.zst'), whole.subarray(0, whole.length - 500));
    server = createServer((request, response) => {
      if (request.url === '/missing') return void response.writeHead(404).end();
      response.writeHead(200, { 'content-length': whole.length });
      if (request.url === '/whole') return void response.end(whole);
      // النت ينقطع في النص
      response.write(whole.subarray(0, whole.length / 2), () => setTimeout(() => response.destroy(), 50));
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    site = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    rmSync(folder, { recursive: true });
  });

  it('1500 لغز، والنتيجة نفسها كل مرة، من ملف أو من موقع، وبإطار أو بإطارات', async () => {
    const sources = [file('small.csv.zst'), file('small.csv.zst'), file('one-frame.csv.zst'), `${site}/whole`];
    const results = await Promise.all(sources.map((source, i) => run([source, file(`bank-${i}.json`)])));
    for (const { code, error } of results) expect([code, error]).toEqual([0, '']);
    const [first, ...others] = sources.map((_, i) => readFileSync(file(`bank-${i}.json`), 'utf8'));
    for (const other of others) expect(other).toBe(first);
    const rows = JSON.parse(first ?? '') as [string, string, string, number, string][];
    expect(rows).toHaveLength(1500);
    // الموقف بعد نقلة الخصم، والحل من الثانية
    for (const [id, fen, moves] of rows.slice(0, 50)) {
      expect(fen.split(' ')[1], id).toBe(moves === 'h8h7' ? 'b' : 'w');
      expect(new Game([], fen).position.legal.map(({ uci }) => uci)).toContain(moves);
    }
  });

  it('انقطاع أو ملف ناقص أو غير موجود: يقولها، ولا يترك ملفًا، ولا يمس القديم', async () => {
    const target = file('kept.json');
    writeFileSync(target, 'القديم');
    const before = readdirSync(folder);
    for (const source of [`${site}/cut`, `${site}/missing`, file('cut.csv.zst'), file('nothing.zst')]) {
      const { code, error } = await run([source, target]);
      expect(code, source).toBe(1);
      expect(error, source).toContain('ما كتبت أي ملف');
    }
    expect(readdirSync(folder)).toEqual(before);
    expect(readFileSync(target, 'utf8')).toBe('القديم');
  });

  it('Node قديم: يقولها أولًا وبوضوح، قبل أي تنزيل', async () => {
    const old = file('old.cjs');
    writeFileSync(old, "delete require('node:zlib').createZstdDecompress; require('node:module').syncBuiltinESMExports();");
    const { code, out, error } = await run([`${site}/whole`, file('never.json')], ['--require', old]);
    expect(code).toBe(1);
    expect(error).toContain('قديم');
    expect(out).toBe('');
    expect(existsSync(file('never.json'))).toBe(false);
  });
});
