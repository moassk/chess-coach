import type { ReactNode } from 'react';

interface RowProps {
  title: string;
  note: string;
  /** الوصف يتغيّر بعد الضغط، فيقرأه القارئ الصوتي */
  live?: boolean;
  /** الوصف رسالة خطأ */
  failed?: boolean;
  children?: ReactNode;
}

/** سطر في الإعدادات: العنوان والوصف، والزر على اليسار. */
export function Row({ title, note, live = false, failed = false, children }: RowProps) {
  return (
    <div className="setting">
      <div>
        <div className="setting-title">{title}</div>
        <div
          className={`setting-note ${failed ? 'setting-note--failed' : ''}`}
          role={live ? 'status' : undefined}
        >
          {note}
        </div>
      </div>
      {children}
    </div>
  );
}
