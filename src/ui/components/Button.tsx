import type { ComponentProps } from 'react';
import './button.css';

interface ButtonProps extends ComponentProps<'button'> {
  look?: 'primary' | 'surface' | 'danger';
}

/** الزر الكبير أسفل الشاشات، ارتفاعه 56. */
export function Button({ look = 'surface', className = '', ...rest }: ButtonProps) {
  return <button type="button" className={`button button--${look} ${className}`} {...rest} />;
}

interface SmallButtonProps extends ComponentProps<'button'> {
  look?: 'surface' | 'primary' | 'outline' | 'danger';
}

/** زر صغير بارتفاع 44 داخل الصفوف والأعلى. */
export function SmallButton({ look = 'surface', className = '', ...rest }: SmallButtonProps) {
  return (
    <button type="button" className={`small-button small-button--${look} ${className}`} {...rest} />
  );
}

interface ChoiceButtonProps extends ComponentProps<'button'> {
  title: string;
  note: string;
  primary?: boolean;
}

/** زر من سطرين: العنوان وتحته الوصف. */
export function ChoiceButton({ title, note, primary = false, ...rest }: ChoiceButtonProps) {
  return (
    <button type="button" className={`choice ${primary ? 'choice--primary' : ''}`} {...rest}>
      <span className="choice-title">{title}</span>
      <span className="choice-note">{note}</span>
    </button>
  );
}
