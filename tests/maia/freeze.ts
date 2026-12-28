import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** كل العمليات التي فتحها هذا الاختبار، ومنها عمليات متصفحه هو فقط. */
function descendants(pid: number): number[] {
  const children = execSync(`pgrep -P ${pid} || true`).toString().split('\n').filter(Boolean);
  return children.flatMap((child) => [Number(child), ...descendants(Number(child))]);
}

/** العمليات المفتوحة الآن. تُؤخذ قبل فتح المتصفح الذي سيُقتل. */
export const openProcesses = (): ReadonlySet<number> => new Set(descendants(process.pid));

/**
 * يقتل المتصفح كله فجأة، مثل ما يفعل iOS إذا احتاج الذاكرة. لا وقت للحفظ الأخير.
 * others كانت مفتوحة قبله: متصفح بقية الاختبارات في العامل نفسه، ولو قُتل لفشل الاختبار التالي.
 */
export function killBrowser(others: ReadonlySet<number>): void {
  for (const pid of descendants(process.pid).filter((one) => !others.has(one))) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // انتهت مع أمها
    }
  }
}

/** العملية التي تعمل فيها الصفحة والـ Worker: renderer في Chromium، وWebProcess في WebKit. */
function isPageProcess(pid: number): boolean {
  try {
    return /--type=renderer|WebProcess/.test(readFileSync(`/proc/${pid}/cmdline`, 'utf8'));
  } catch {
    // انتهت قبل أن نقرأها
    return false;
  }
}

/**
 * يوقف عملية الصفحة من نظام التشغيل ثم يكملها، مثل ما يفعل الآيفون بتطبيق خرجت منه.
 * على لينكس فقط.
 */
export async function freezePage(milliseconds: number): Promise<void> {
  const pages = descendants(process.pid).filter(isPageProcess);
  if (pages.length === 0) throw new Error('عملية الصفحة غير موجودة');
  for (const pid of pages) process.kill(pid, 'SIGSTOP');
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
  for (const pid of pages) process.kill(pid, 'SIGCONT');
}
