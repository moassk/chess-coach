import type { ReactNode } from 'react';
import { CloseIcon, SettingsIcon } from './icons';
import { navigate } from '../router';
import './topbar.css';

interface IconButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
}

/** أيقونة في الجوال، ونص في شاشات اللعب على الكمبيوتر (topbar.css). */
function IconButton({ label, onClick, children }: IconButtonProps) {
  return (
    <button type="button" className="icon-button" aria-label={label} onClick={onClick}>
      {children}
      <span className="icon-button-text">{label}</span>
    </button>
  );
}

export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton label={label} onClick={onClick}>
      <CloseIcon />
    </IconButton>
  );
}

export function SettingsButton() {
  return (
    <IconButton label="الإعدادات" onClick={() => navigate('/settings')}>
      <SettingsIcon />
    </IconButton>
  );
}

interface TopBarProps {
  title: string;
  /** الزر على اليمين */
  start: ReactNode;
  /** على اليسار. إذا ما فيه شي يبقى مكانه فاضيًا والعنوان في الوسط */
  end?: ReactNode;
}

export function TopBar({ title, start, end }: TopBarProps) {
  return (
    <header className="topbar">
      {start}
      <h1 className="topbar-title">{title}</h1>
      {end ?? <span className="topbar-spacer" />}
    </header>
  );
}
