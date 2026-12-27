import type { ReactNode } from 'react';
import { CloseIcon, SettingsIcon } from './icons';
import { navigate } from '../router';
import './topbar.css';

interface IconButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}

export function IconButton({ label, onClick, children, className = '' }: IconButtonProps) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton label={label} onClick={onClick} className="icon-button--close">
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
