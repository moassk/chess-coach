import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { compareWithReference, REFERENCE } from '../../src/engine/maia/compare';
import { createMaiaSession, type MaiaSession } from '../../src/engine/maia/session';

const MODEL = 'src/engine/maia/maia3-5m.fp16.onnx';
const RUNTIME = createRequire(import.meta.url).resolve(
  'onnxruntime-web/ort-wasm-simd-threaded.wasm',
);
const bytesOf = (path: string) => new Uint8Array(readFileSync(path)).buffer;

/**
 * الفرق المسموح في احتمال أي نقلة، ومصدره دقة fp16 فقط. المقاس في 27 ديسمبر 2026 على المواقف الـ110:
 *   نسخة fp32 بنفس كودنا: أكبر فرق 0.000003، يعني الترميز والترتيب صحيحان.
 *   نسخة fp16: أكبر فرق 0.0028، ونفس الرقم على ONNX Runtime الأصلي خارج المتصفح.
 * أي خطأ في ترتيب القنوات أو النقلات أو التقييمين يعطي فرقًا أكبر بكثير.
 */
const TOLERANCE = 0.005;

describe('Maia-3 5M fp16 على wasm مقابل الكود الأصلي بـ PyTorch', () => {
  let maia: MaiaSession;
  beforeAll(async () => {
    maia = await createMaiaSession(bytesOf(RUNTIME), bytesOf(MODEL));
  }, 30_000);

  it.each(REFERENCE)('$name', async (position) => {
    const difference = compareWithReference(position, await maia.evaluate(position));
    expect(difference.move).toBeLessThan(TOLERANCE);
    expect(difference.value).toBeLessThan(TOLERANCE);
    expect(difference.sameTopMove).toBe(true);
  });

  it('قلب التقييمين يتجاوز الحد، يعني المقارنة تمسك الخطأ الخفيف', async () => {
    const position = REFERENCE[6];
    if (!position) throw new Error('المرجع ناقص');
    const { fen, eloSelf, eloOppo } = position;
    const swapped = await maia.evaluate({ fen, eloSelf: eloOppo, eloOppo: eloSelf });
    expect(compareWithReference(position, swapped).move).toBeGreaterThan(TOLERANCE * 2);
  });
});
