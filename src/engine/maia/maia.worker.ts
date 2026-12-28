import { loadEngineFiles } from '../download';
import { MAIA_FILES } from './files';
import type { MaiaReply, MaiaRequest } from './protocol';
import { createMaiaSession, type MaiaSession } from './session';

/** Maia كله هنا، عشان الواجهة ما تتجمد وهو يحسب. */
const reply = (message: MaiaReply) => self.postMessage(message);
const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

let session: Promise<MaiaSession> | null = null;

async function load(): Promise<MaiaSession> {
  const started = performance.now();
  const { files, fromCache, saved } = await loadEngineFiles('chess-coach-engines', MAIA_FILES, (ratio) =>
    reply({ type: 'progress', ratio }),
  );
  const downloaded = performance.now();
  const maia = await createMaiaSession(files.runtime, files.model);
  reply({
    type: 'ready',
    report: {
      fromCache,
      saved,
      downloadMs: downloaded - started,
      setupMs: performance.now() - downloaded,
    },
  });
  return maia;
}

self.onmessage = async ({ data }: MessageEvent<MaiaRequest>) => {
  if (data.type === 'load') {
    session = load();
    session.catch((error) => reply({ type: 'load-failed', message: textOf(error) }));
    return;
  }
  try {
    if (!session) throw new Error('المحرك لم يُحمَّل');
    const maia = await session;
    reply({ type: 'result', id: data.id, result: await maia.evaluate(data.input) });
  } catch (error) {
    reply({ type: 'failed', id: data.id, message: textOf(error) });
  }
};
