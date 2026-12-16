/**
 * شريط تابات واحد لكل الشاشات: تراك واحد (سطح غامق شوية + حد)، والتاب النشِط
 * بيقف فوقه كسطح أبيض مرتفع بنص ملوّن. الشكل واحد في لوحة الأدمن ولوحة الطالب
 * (نسخة React ونسخة Next)، والحالة الوظيفية بس (حذف) بتاخد الأحمر.
 *
 * الكيبورد: التابات كلها role="tab" جوه role="tablist"، تنقّل بالأسهم
 * (بيتبع اتجاه الصفحة في العربي) وHome/End، والتفعيل بـEnter/Space.
 */
import React from 'react';
import { cn } from '../../lib/cn';

export type TabTone = 'default' | 'danger';
export type TabSize = 'md' | 'lg';

export const tabListClass =
  'inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-line bg-surface-muted p-1';

export function tabClass(
  active: boolean,
  tone: TabTone = 'default',
  size: TabSize = 'md',
  className?: string
): string {
  const base =
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border font-bold transition-colors cursor-pointer ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 focus-visible:ring-offset-1 ' +
    'disabled:cursor-not-allowed disabled:opacity-50';
  const sizing = size === 'lg' ? 'min-h-[44px] px-4 text-xs' : 'min-h-[40px] px-3.5 text-[11px]';
  const skin = active
    ? tone === 'danger'
      ? 'border-red-200 bg-surface-raised text-red-700 shadow-panel'
      : 'border-line bg-surface-raised text-brand-blue-dark shadow-panel'
    : tone === 'danger'
      ? 'border-transparent text-slate-500 hover:bg-red-50 hover:text-red-700'
      : 'border-transparent text-slate-500 hover:bg-surface-raised hover:text-ink';
  return cn(base, sizing, skin, className);
}

export function tabBadgeClass(active: boolean): string {
  return cn(
    'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
    active ? 'bg-brand-blue text-white' : 'bg-slate-100 text-slate-600'
  );
}

/** تاب الشريط السفلي في الموبايل: نفس اللغة، بس أيقونة فوق النص. */
export function bottomTabClass(active: boolean, className?: string): string {
  return cn(
    'flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-center text-[10px] font-bold leading-tight transition-colors cursor-pointer',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40',
    active ? 'bg-brand-blue/10 text-brand-blue-dark' : 'text-slate-500 hover:bg-slate-100 hover:text-ink',
    className
  );
}

/** تنقّل الأسهم بين تابات شريط واحد، مع احترام اتجاه الصفحة (RTL). */
function handleTabKeys(event: React.KeyboardEvent<HTMLElement>): void {
  const list = event.currentTarget;
  const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'));
  if (tabs.length === 0) return;
  const index = tabs.indexOf(document.activeElement as HTMLElement);
  if (index === -1) return;
  const rtl = getComputedStyle(list).direction === 'rtl';
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
  let next = index;
  if (event.key === forward) next = (index + 1) % tabs.length;
  else if (event.key === backward) next = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  else return;
  event.preventDefault();
  tabs[next]?.focus();
}

export type TabListProps = React.HTMLAttributes<HTMLDivElement> & {
  /** اسم الشريط لقارئ الشاشة، مثال: «أقسام لوحة الأدمن» */
  label: string;
};

export const TabList: React.FC<TabListProps> = ({ label, className, children, ...rest }) => (
  <div
    role="tablist"
    aria-label={label}
    className={cn(tabListClass, className)}
    onKeyDown={handleTabKeys}
    {...rest}
  >
    {children}
  </div>
);

export type TabProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  active: boolean;
  tone?: TabTone;
  size?: TabSize;
};

export const Tab: React.FC<TabProps> = ({ active, tone = 'default', size = 'md', className, type = 'button', ...rest }) => (
  <button
    type={type}
    role="tab"
    aria-selected={active}
    tabIndex={active ? 0 : -1}
    className={tabClass(active, tone, size, className)}
    {...rest}
  />
);
