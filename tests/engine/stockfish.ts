import { createRequire } from 'node:module';
import type { PositionLines } from '../../src/engine/stockfish/lines';
import { UciEngine } from '../../src/engine/stockfish/uci';

interface Program {
  listener: (line: string) => void;
  processCommand: (command: string) => void;
}

const require = createRequire(import.meta.url);
// مرة واحدة: الملف يغيّر ما يصدّره بعد أول تشغيل، فطلبه مرة ثانية يعطي دالة مختلفة
const creators = new Map<string, () => Program | Promise<Program>>();
const creatorOf = (file: string) => {
  const known = creators.get(file) ?? (require(`stockfish/bin/${file}`) as () => Program);
  creators.set(file, known);
  return known;
};

/** Stockfish الحقيقي داخل Node، بنفس ملف wasm المنشور. */
export const loadStockfish = (): Promise<UciEngine> => load('stockfish-19-lite-single.js');

/** Stockfish الكامل، بشبكته الكبيرة. لأدوات القياس فقط، ولا يدخل الموقع. */
export const loadFullStockfish = (): Promise<UciEngine> => load('stockfish-19-single.js');

async function load(file: string): Promise<UciEngine> {
  const program = await creatorOf(file)();
  const engine = new UciEngine((command) => program.processCommand(command));
  program.listener = (line) => engine.receive(line);
  await engine.prepare();
  return engine;
}

/** كل مواقف المباراة بالترتيب، كما يحللها التطبيق. محركان معًا في Node يوقف أحدهما الآخر، فمن عنده محرك يمرره. */
export async function analyzeGame(
  moves: readonly string[],
  given?: UciEngine,
): Promise<PositionLines[]> {
  const engine = given ?? (await loadStockfish());
  const lines: PositionLines[] = [];
  for (let ply = 0; ply <= moves.length; ply += 1) {
    const position = await engine.analyze(moves.slice(0, ply));
    if (!position) throw new Error('التحليل توقف');
    lines.push(position);
  }
  return lines;
}
