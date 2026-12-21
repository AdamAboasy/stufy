import React, { useRef } from 'react';
import { tabClass, tabListClass } from '../ui/tabs';
import { cn } from '../../lib/cn';
import {
  nextTodayHubTabIndex,
  todayHubBadgeLabel,
  todayHubTabLabel,
  type TodayHubBadgeKind,
  type TodayHubTab
} from '../../lib/todayHub';

/**
 * مركز «أسبوعي»: شريط تابات واحد بيجمع كروت الأسبوع الخمسة بدل
 * ما تترص ورا بعض على شاشة النهاردة. المركز نفسه ما بيحسبش حاجة:
 * التابات المتاحة والافتراضي والشارات من todayHub.ts، والمحتوى اللي
 * بيوصله هو كارت التاب المختار بس، فباقي الكروت ما بتتركبش ولا
 * بتتنزّل ملفاتها الكسولة إلا لما الطالب يفتح تابها.
 * الكيبورد: أسهم بتلف وبتتبع اتجاه الصفحة وبتفعّل على طول،
 * وHome/End لأول وآخر تاب، والتاب المختار بس اللي في ترتيب Tab.
 */

interface WeeklyHubProps {
  tabs: TodayHubTab[];
  activeTab: TodayHubTab;
  onSelect: (tab: TodayHubTab) => void;
  badges: Partial<Record<TodayHubTab, TodayHubBadgeKind>>;
  isArabic: boolean;
  /** كارت التاب المختار بس */
  children: React.ReactNode;
}

const badgeDotClass = (kind: TodayHubBadgeKind): string =>
  kind === 'ready' ? 'bg-emerald-500' : 'bg-amber-500';

export const WeeklyHub: React.FC<WeeklyHubProps> = ({
  tabs,
  activeTab,
  onSelect,
  badges,
  isArabic,
  children
}) => {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
    const currentIndex = target ? Number(target.dataset.index) : tabs.indexOf(activeTab);
    const next = nextTodayHubTabIndex({
      currentIndex,
      key: event.key,
      count: tabs.length,
      rtl: isArabic
    });
    if (next === null) return;
    event.preventDefault();
    const tab = tabs[next];
    if (!tab) return;
    onSelect(tab);
    tabRefs.current[next]?.focus();
  };

  return (
    <section
      aria-labelledby="weekly-hub-title"
      className="rounded-3xl border border-slate-200 bg-slate-50/70 p-2.5 sm:p-3 space-y-2.5"
    >
      <h2 id="weekly-hub-title" className="px-1.5 pt-1 text-sm font-bold text-slate-900">
        {isArabic ? 'أسبوعي' : 'My week'}
      </h2>
      <div
        role="tablist"
        aria-label={isArabic ? 'كروت الأسبوع' : 'Weekly cards'}
        className={cn(tabListClass, 'flex w-full')}
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab, index) => {
          const active = tab === activeTab;
          const badge = badges[tab];
          const label = todayHubTabLabel(tab, isArabic);
          return (
            <button
              key={tab}
              ref={el => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`weekly-hub-tab-${tab}`}
              data-index={index}
              aria-selected={active}
              aria-controls={`weekly-hub-panel-${tab}`}
              aria-label={
                badge
                  ? `${label}${isArabic ? '، ' : ', '}${todayHubBadgeLabel(badge, isArabic)}`
                  : label
              }
              tabIndex={active ? 0 : -1}
              onClick={() => onSelect(tab)}
              className={tabClass(
                active,
                'default',
                'md',
                'relative min-w-0 flex-1 shrink basis-0 overflow-hidden px-1 text-[11px] sm:px-3.5 sm:text-xs'
              )}
            >
              {label}
              {badge && (
                <span
                  aria-hidden="true"
                  className={`absolute top-1.5 end-1.5 h-2 w-2 rounded-full ${badgeDotClass(badge)}`}
                />
              )}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`weekly-hub-panel-${activeTab}`}
        aria-labelledby={`weekly-hub-tab-${activeTab}`}
        tabIndex={0}
        className="rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
      >
        {children}
      </div>
    </section>
  );
};
