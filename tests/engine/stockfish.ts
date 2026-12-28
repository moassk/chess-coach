import { createRequire } from 'node:module';
import { UciEngine } from '../../src/engine/stockfish/uci';

const require = createRequire(import.meta.url);

/** Stockfish الحقيقي داخل Node، بنفس ملف wasm المنشور. */
export async function loadStockfish(): Promise<UciEngine> {
  const create = require('stockfish/bin/stockfish-19-lite-single.js') as () => {
    listener: (line: string) => void;
    processCommand: (command: string) => void;
  };
  const program = create();
  const engine = new UciEngine((command) => program.processCommand(command));
  program.listener = (line) => engine.receive(line);
  await engine.prepare();
  return engine;
}
