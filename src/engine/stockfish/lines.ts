/** حد التحليل لكل موقف. العمق يحدد الزمن والدقة، وتغييره يغيّر التصنيفات: راجع docs/STATUS.md. */
export const ANALYSIS_LIMIT = { depth: 12, lines: 2 } as const;

export interface SearchLimit {
  depth: number;
  /** كم نقلة مختلفة يرجعها، الأفضل أولًا */
  lines: number;
  /** يقف عندها ولو لم يكمل العمق. عدد ثابت لا زمن، فنفس الموقف يعطي نفس الجواب */
  nodes?: number;
}

/**
 * لأسئلة «وش أسوي؟»: النقلات القريبة من الأفضل كثيرة في الموقف الهادي، فنطلب 8.
 * السقف لأن موقفًا نادرًا يأخذ 15 ثانية بدونه: معه أقل من ثانية، والعمق من 9 إلى 12.
 */
export const WIDE_LIMIT: SearchLimit = { depth: 12, lines: 8, nodes: 400_000 };

/** يُكتب مع التحليل المحفوظ. إذا تغيّر المحرك أو الحد يُعاد التحليل بدل خلط نتيجتين. */
export const ANALYSIS_ENGINE = `stockfish-19-lite/${ANALYSIS_LIMIT.depth}/${ANALYSIS_LIMIT.lines}`;

/** أقصى ما يُحفظ من خط المحرك. يكفي لإثبات الشرح، وأطول كش مات نشرحه 5 نقلات. */
const PV_LENGTH = 10;

/** من جهة صاحب الدور. mate موجب: يعطي كش مات في هذا العدد من نقلاته، وسالب: ينعطى. */
export type Score = { cp: number } | { mate: number };

export interface EngineLine {
  score: Score;
  /** النقلات بصيغة UCI، أولها النقلة المقترحة */
  pv: readonly string[];
}

/** أفضل نقلتين في موقف، الأفضل أولًا. واحدة إذا لا توجد غيرها، وفارغة إذا انتهت المباراة. */
export type PositionLines = readonly EngineLine[];

/** «info depth 12 ... multipv 1 score cp 35 ... pv e2e4 e7e5». أي سطر ثاني يرجع null. */
export function parseInfo(text: string): { rank: number; line: EngineLine } | null {
  // حدود مؤقتة أثناء البحث، لا تقييم نهائي
  if (/ (lower|upper)bound /.test(text)) return null;
  const match = text.match(/^info .*\bmultipv (\d+) score (cp|mate) (-?\d+) .*\bpv (.+)$/);
  if (!match) return null;
  const [, rank, unit, value, pv = ''] = match;
  const score = unit === 'cp' ? { cp: Number(value) } : { mate: Number(value) };
  return {
    rank: Number(rank),
    line: { score, pv: pv.trim().split(/\s+/).slice(0, PV_LENGTH) },
  };
}
