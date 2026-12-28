import { createRequire } from 'node:module';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { UciEngine } from '../../src/engine/stockfish/uci';

interface Program {
  listener: (line: string) => void;
  processCommand: (command: string) => void;
}

// مرة واحدة هنا: الملف يغيّر ما يصدّره بعد أول تشغيل، فطلبه مرة ثانية يعطي دالة مختلفة
const create = createRequire(import.meta.url)(
  'stockfish/bin/stockfish-19-lite-single.js',
) as () => Program;

/** Stockfish الحقيقي داخل Node، بنفس ملف wasm المنشور. */
export async function loadStockfish(): Promise<UciEngine> {
  const program = create();
  const engine = new UciEngine((command) => program.processCommand(command));
  program.listener = (line) => engine.receive(line);
  await engine.prepare();
  return engine;
}

/** كل مواقف المباراة بالترتيب، كما يحللها التطبيق. */
export async function analyzeGame(moves: readonly string[]): Promise<PositionLines[]> {
  const engine = await loadStockfish();
  const lines: PositionLines[] = [];
  for (let ply = 0; ply <= moves.length; ply += 1) {
    const position = await engine.analyze(moves.slice(0, ply));
    if (!position) throw new Error('التحليل توقف');
    lines.push(position);
  }
  return lines;
}
