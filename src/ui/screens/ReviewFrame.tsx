import type { ReactNode } from 'react';
import { CloseButton } from '../components/TopBar';
import { navigate } from '../router';
import './review.css';
import './review-stages.css';

/** أعلى شاشة التحليل، ثابت في كل حالاتها. */
export function ReviewFrame({ tabs, children }: { tabs?: ReactNode; children: ReactNode }) {
  return (
    <main className="fit">
      <div className="fit-body review">
        <header className="review-header">
          <h1 className="review-title">تحليل المباراة</h1>
          <CloseButton label="خروج" onClick={() => navigate('/')} />
          {tabs}
        </header>
        {children}
      </div>
    </main>
  );
}
