import type { ReactNode } from 'react';
import { CloseButton } from '../components/TopBar';
import { navigate } from '../router';
import './review.css';
import './review-stages.css';

interface ReviewFrameProps {
  tabs?: ReactNode;
  children: ReactNode;
  onExit?: () => void;
}

/** أعلى شاشة التحليل، ثابت في كل حالاتها. */
export function ReviewFrame({ tabs, children, onExit = () => navigate('/') }: ReviewFrameProps) {
  return (
    <main className="fit">
      <div className="fit-body review">
        <header className="review-header">
          <h1 className="review-title">تحليل المباراة</h1>
          <CloseButton label="خروج" onClick={onExit} />
          {tabs}
        </header>
        {children}
      </div>
    </main>
  );
}
