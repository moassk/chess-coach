import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createMaiaSession, type MaiaSession } from '../../src/engine/maia/session';

const RUNTIME = createRequire(import.meta.url).resolve(
  'onnxruntime-web/ort-wasm-simd-threaded.wasm',
);
const bytesOf = (path: string) => new Uint8Array(readFileSync(path)).buffer;

/** Maia الحقيقي داخل Node، بنفس ملف النموذج وملف wasm المنشورين. */
export const loadMaia = (): Promise<MaiaSession> =>
  createMaiaSession(bytesOf(RUNTIME), bytesOf('src/engine/maia/maia3-5m.fp16.onnx'));
