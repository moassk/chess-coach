import type { MaiaInput, MaiaResult } from './session';

/** الرسائل بين الواجهة والـ Worker. */
export type MaiaRequest = { type: 'load' } | { type: 'evaluate'; id: number; input: MaiaInput };

export interface LoadReport {
  /** true إذا كانت الملفات محفوظة على الجهاز من قبل */
  fromCache: boolean;
  /** false إذا ما انحفظت، فبتنزل مرة ثانية */
  saved: boolean;
  downloadMs: number;
  setupMs: number;
}

export type MaiaReply =
  | { type: 'progress'; ratio: number }
  | { type: 'ready'; report: LoadReport }
  | { type: 'load-failed'; message: string }
  | { type: 'result'; id: number; result: MaiaResult }
  | { type: 'failed'; id: number; message: string };
