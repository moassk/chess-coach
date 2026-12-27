import runtimeUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import type { EngineFile } from '../download';
import modelUrl from './maia3-5m.fp16.onnx?url';

/** الأحجام والبصمات تُفحص مقابل الملفات نفسها في tests/unit/engineFiles.test.ts. */
export const MAIA_FILES = {
  /** الأوزان: لا تنضغط، فحجم تحميلها هو حجمها */
  model: {
    url: modelUrl,
    bytes: 10_755_531,
    sha256: 'ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa',
    downloadShare: 0.74,
  },
  /** مشغّل ONNX: 14.8 ميجا، وينزل مضغوطًا حوالي 3.8 */
  runtime: {
    url: runtimeUrl,
    bytes: 14_848_852,
    sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
    downloadShare: 0.26,
  },
} satisfies Record<string, EngineFile>;
