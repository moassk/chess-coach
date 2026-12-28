import scriptUrl from 'stockfish/bin/stockfish-19-lite-single.js?url&no-inline';
import wasmUrl from 'stockfish/bin/stockfish-19-lite-single.wasm?url';
import type { EngineFile } from '../download';

/** Stockfish 19 lite بخيط واحد. الأحجام والبصمات تُفحص في tests/unit/engineFiles.test.ts. */
export const STOCKFISH_FILES = {
  script: {
    url: scriptUrl,
    bytes: 28_360,
    sha256: '2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c',
    downloadShare: 0.01,
  },
  /** المحرك وشبكته معًا. ينزل مضغوطًا حوالي 1.2 ميجا */
  wasm: {
    url: wasmUrl,
    bytes: 1_845_971,
    sha256: 'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de',
    downloadShare: 0.99,
  },
} satisfies Record<string, EngineFile>;
