import type { ReactNode } from 'react';
import { CloseIcon, SettingsIcon } from './icons';
import { SURE_TEXT } from '../play/useTwoStep';
import { navigate } from '../router';
import './topbar.css';

interface IconButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
  /** نص بدل الأيقونة في كل المقاسات، مثل «متأكد؟» */
  asText?: boolean;
}

/** أيقونة في الجوال، ونص في شاشات اللعب على الكمبيوتر (topbar.css). */
function IconButton({ label, onClick, children, asText = false }: IconButtonProps) {
  return (
    <button
      type="button"
      className={`icon-button ${asText ? 'icon-button--sure' : ''}`}
      aria-label={label}
      onClick={onClick}
    >
      {children}
      <span className="icon-button-text">{label}</span>
    </button>
  );
}

interface CloseButtonProps {
  label: string;
  onClick: () => void;
  /** ينتظر الضغطة الثانية */
  armed?: boolean;
}

export function CloseButton({ label, onClick, armed = false }: CloseButtonProps) {
  return (
    <IconButton label={armed ? SURE_TEXT : label} onClick={onClick} asText={armed}>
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
