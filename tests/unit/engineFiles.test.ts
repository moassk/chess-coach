import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { MAIA_FILES } from '../../src/engine/maia/files';
import { STOCKFISH_FILES } from '../../src/engine/stockfish/files';

const { resolve } = createRequire(import.meta.url);

describe.each([
  ['Maia', MAIA_FILES.model, 'src/engine/maia/maia3-5m.fp16.onnx'],
  ['مشغّل ONNX', MAIA_FILES.runtime, resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm')],
  ['Stockfish', STOCKFISH_FILES.wasm, resolve('stockfish/bin/stockfish-19-lite-single.wasm')],
  ['مشغّل Stockfish', STOCKFISH_FILES.script, resolve('stockfish/bin/stockfish-19-lite-single.js')],
])('ملف المحرك: %s', (_, file, path) => {
  it('حجمه وبصمته كما في files.ts', () => {
    const data = readFileSync(path);
    expect(data.length).toBe(file.bytes);
    expect(createHash('sha256').update(data).digest('hex')).toBe(file.sha256);
  });
});

it.each([
  ['Maia', MAIA_FILES],
  ['Stockfish', STOCKFISH_FILES],
])('أنصبة شريط التقدم مجموعها 1: %s', (_, files) => {
  const total = Object.values(files).reduce((sum, file) => sum + file.downloadShare, 0);
  expect(total).toBeCloseTo(1);
});

it('بصمات المحركات مكتوبة في NOTICE.md', () => {
  const notice = readFileSync('NOTICE.md', 'utf8');
  for (const file of [MAIA_FILES.model, ...Object.values(STOCKFISH_FILES)]) {
    expect(notice).toContain(file.sha256);
  }
});
