import { loadEngineFiles } from '../download';
import { STOCKFISH_FILES } from './files';
import type { StockfishReply, StockfishRequest } from './protocol';
import { UciEngine } from './uci';

const reply = (message: StockfishReply) => self.postMessage(message);
const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * يشغّل ملف Stockfish كما هو، بدون تعديل، داخل هذا الـ Worker.
 * الملف مكتوب ليكون هو الـ Worker نفسه: يقرأ fetch وpostMessage وonmessage. نعطيه نسخة منها:
 * fetch يرجّع ملف wasm الذي فحصنا بصمته، والرسائل تمر على UciEngine.
 */
async function start(script: string, wasm: ArrayBuffer): Promise<UciEngine> {
  const run = new Function('fetch', 'postMessage', 'onmessage', `${script}\n;return onmessage;`);
  const headers = { 'Content-Type': 'application/wasm' };
  const receive: (event: { data: string }) => void = run(
    async () => new Response(wasm, { headers }),
    (line: string) => engine.receive(line),
    null,
  );
  const engine = new UciEngine((command) => receive({ data: command }));
  await engine.prepare();
  return engine;
}

let engine: Promise<UciEngine> | null = null;

async function load(): Promise<UciEngine> {
  const { files, fromCache } = await loadEngineFiles('chess-coach-stockfish', STOCKFISH_FILES);
  const ready = await start(new TextDecoder().decode(files.script), files.wasm);
  reply({ type: 'ready', fromCache });
  return ready;
}

self.onmessage = async ({ data }: MessageEvent<StockfishRequest>) => {
  if (data.type === 'load') {
    engine = load();
    engine.catch((error) => reply({ type: 'load-failed', message: textOf(error) }));
    return;
  }
  try {
    if (!engine) throw new Error('المحرك لم يُحمَّل');
    const ready = await engine;
    if (data.type === 'stop') return ready.stop();
    const search = data.type === 'probe' ? ready.probe(data.fen, data.lines) : ready.analyze(data.moves);
    reply({ type: 'result', id: data.id, lines: await search });
  } catch (error) {
    if (data.type !== 'stop') reply({ type: 'failed', id: data.id, message: textOf(error) });
  }
};
