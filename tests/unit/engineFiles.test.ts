import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { MAIA_FILES } from '../../src/engine/maia/files';

const PATHS = {
  model: 'src/engine/maia/maia3-5m.fp16.onnx',
  runtime: createRequire(import.meta.url).resolve(
    'onnxruntime-web/ort-wasm-simd-threaded.wasm',
  ),
};

describe.each(['model', 'runtime'] as const)('ملف المحرك %s', (name) => {
  it('حجمه وبصمته كما في files.ts', () => {
    const data = readFileSync(PATHS[name]);
    expect(data.length).toBe(MAIA_FILES[name].bytes);
    expect(createHash('sha256').update(data).digest('hex')).toBe(MAIA_FILES[name].sha256);
  });
});

it('أنصبة شريط التقدم مجموعها 1', () => {
  const total = Object.values(MAIA_FILES).reduce((sum, file) => sum + file.downloadShare, 0);
  expect(total).toBeCloseTo(1);
});

it('بصمة النموذج مكتوبة في NOTICE.md', () => {
  expect(readFileSync('NOTICE.md', 'utf8')).toContain(MAIA_FILES.model.sha256);
});
