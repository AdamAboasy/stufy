import React, { useMemo, useState } from 'react';
import { ChevronDown, Clock3, Map as MapIcon, Route, TriangleAlert } from 'lucide-react';
import {
  mapLinks,
  mapPointCount,
  minutesLabel,
  studyRoute,
  type LessonMap,
  type LessonMapLang
} from '../../lib/lessonMap';

interface Props {
  map: LessonMap | null;
  /** لغة الكتاب: بتحدد اتجاه محتوى الخريطة، مش لغة الواجهة */
  lang: LessonMapLang;
  isArabic: boolean;
  /** في وضع الامتحان بنفتحها من الأول قبل ما الطالب يبدأ */
  defaultOpen?: boolean;
  /** جوّه شاشة تانية (شاشة ما قبل الامتحان): من غير الهوامش الخارجية */
  flush?: boolean;
}

/**
 * القانون اللي فيه كلام عربي ورموز: كل مقطع عربي بيتحط في <bdi> عشان
 * يفضل وحدة واحدة، والأقواس والرموز تفضل بترتيبها المنطقي. من غير كده
 * السطر بيتقلب والتلميذ بيقرا القانون بالمقلوب.
 */
const formulaParts = (text: string): React.ReactNode[] =>
  text.split(/([\u0600-\u06FF][\u0600-\u06FF\u064B-\u0652]*)/u).map((part, index) =>
    index % 2 === 1 ? <bdi key={index}>{part}</bdi> : <React.Fragment key={index}>{part}</React.Fragment>
  );

/**
 * خريطة الدرس وطريقة مذاكرته، فوق الشرح والأسئلة.
 *
 * الخريطة بتترسم بخطوط حقيقية مش صورة: خط بينزل من الفكرة المركزية، وخط
 * أفقي بيمشي فوق الفروع، وكل فرع ليه وصلة صغيرة نازلة منه. كده الشكل
 * بيتقرأ على ٣٦٠px وعلى الديسكتوب، والنص فضل نص (بيتكبّر، بيتحدد،
 * وقارئ الشاشة بيقراه) مش SVG.
 *
 * من غير خريطة للدرس: مفيش مكان فاضي ولا رسالة «قريبًا»، المكوّن ما بيرجعش حاجة.
 */
export const LessonMapPanel: React.FC<Props> = ({ map, lang, isArabic, defaultOpen = true, flush = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const route = useMemo(() => studyRoute(map), [map]);
  const links = useMemo(() => mapLinks(map), [map]);

  if (!map) return null;

  const branches = map.mindMap.branches;
  const points = mapPointCount(map);
  const contentDir = lang === 'ar' ? 'rtl' : 'ltr';
  const baseId = `lesson-map-${map.lessonId.replace(/[^A-Za-z0-9]+/g, '-')}`;
  const titleId = `${baseId}-title`;
  const bodyId = `${baseId}-body`;

  return (
    <section
      aria-labelledby={titleId}
      className={`${flush ? '' : 'mx-4 mt-3'} overflow-hidden rounded-2xl border border-line bg-surface-raised shadow-panel`}
    >
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h3 id={titleId} className="flex items-center gap-1.5 text-xs font-black text-slate-900">
            <MapIcon className="h-4 w-4 shrink-0 text-brand-blue-dark" aria-hidden="true" />
            {isArabic ? 'خريطة الدرس' : 'Lesson map'}
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            {isArabic
              ? `${branches.length} فروع · ${points} نقطة · مذاكرة ${minutesLabel(map.study.totalMinutes, true)}`
              : `${branches.length} branches · ${points} points · ${minutesLabel(map.study.totalMinutes, false)} of study`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-xl border border-line bg-surface px-2 text-[11px] font-bold text-slate-700 hover:border-brand-blue/60"
        >
          {open ? (isArabic ? 'اقفل' : 'Hide') : isArabic ? 'افتح' : 'Show'}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {open && (
        <div id={bodyId} dir={contentDir} className="space-y-5 px-4 py-4">
          {/* الفكرة المركزية: قمة الخريطة */}
          <div className="rounded-xl border border-brand-blue/30 bg-brand-blue/5 px-3 py-2.5 text-center">
            <p className="text-[10px] font-bold text-brand-blue-dark">
              {isArabic ? 'الفكرة المركزية' : 'Central idea'}
            </p>
            <p className="mt-1 text-sm font-black leading-snug text-slate-900">{map.mindMap.center}</p>
          </div>

          <div className="mx-auto h-3 w-px bg-slate-300" aria-hidden="true" />

          {/* الفروع: كل واحد متوصل بالخط الأفقي بوصلة نازلة */}
          <div className="border-t border-slate-300 pt-3">
            <ol className="grid gap-3 sm:grid-cols-2">
              {branches.map((branch, index) => (
                <li key={branch.id} className="rounded-xl border border-line bg-surface p-3">
                  <p className="flex items-baseline gap-1.5 text-xs font-black leading-snug text-slate-900">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-blue/10 text-[10px] font-black text-brand-blue-dark">
                      {index + 1}
                    </span>
                    <span className="min-w-0">{branch.title}</span>
                  </p>
                  <ul className="mt-1.5 space-y-1 ps-4">
                    {branch.points.map(point => (
                      <li
                        key={point}
                        className="list-disc text-[11.5px] leading-relaxed text-slate-700 marker:text-slate-300"
                      >
                        {point}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>

          {/* الروابط بين الفروع: معنى الرابط مكتوب، مش سهم */}
          {links.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold text-slate-500">
                {isArabic ? 'روابط بين الفروع' : 'Links between branches'}
              </p>
              <ul className="space-y-1.5">
                {links.map(link => (
                  <li
                    key={`${link.from}-${link.to}`}
                    className="flex flex-wrap items-center gap-1.5 text-[11px] leading-relaxed"
                  >
                    <span className="rounded-lg border border-line bg-surface px-2 py-0.5 font-bold text-slate-800">
                      {link.fromTitle}
                    </span>
                    <span className="font-bold text-brand-blue-dark">{link.relation}</span>
                    <span className="rounded-lg border border-line bg-surface px-2 py-0.5 font-bold text-slate-800">
                      {link.toTitle}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* طريقة المذاكرة: مسار مرتّب بالدقايق */}
          <div className="space-y-2 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                <Route className="h-4 w-4 shrink-0 text-brand-blue-dark" aria-hidden="true" />
                {isArabic ? 'طريقة مذاكرة الدرس' : 'How to study this lesson'}
              </h4>
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-blue/10 px-2.5 py-1 text-[10px] font-black text-brand-blue-dark">
                <Clock3 className="h-3 w-3" aria-hidden="true" />
                {minutesLabel(map.study.totalMinutes, isArabic)}
              </span>
            </div>

            <ol className="space-y-2">
              {route.map((step, index) => (
                <li key={`${index}-${step.do.slice(0, 12)}`} className="flex gap-2 rounded-xl border border-line bg-surface p-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-black text-white">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] leading-relaxed text-slate-800">{step.do}</p>
                    <p className="mt-1 text-[10px] font-bold text-slate-500">
                      {step.branchTitle ? `${step.branchTitle} · ` : ''}
                      {minutesLabel(step.minutes, isArabic)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-bold text-slate-500">
                {isArabic ? 'احفظ بالحرف' : 'Memorise exactly'}
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {map.study.memorize.map((item, index) => {
                  const label = 'label' in item ? item.label : '';
                  const formula = 'formula' in item ? item.formula : '';
                  return (
                    <li key={`${index}-${label || formula || ('text' in item ? item.text : '')}`} className="list-disc ps-4 text-[11.5px] leading-relaxed text-slate-700 marker:text-slate-300">
                      {label && <span className="block font-bold text-slate-800">{label}</span>}
                      {formula ? (
                        // القانون LTR وبكل كلمة عربية معزولة، عشان الأقواس
                        // والرموز تفضل في ترتيبها والتلميذ يقراه صح
                        <span
                          dir="ltr"
                          style={{ display: 'block', textAlign: 'left', unicodeBidi: 'isolate' }}
                          className="font-medium"
                        >
                          {formulaParts(formula)}
                        </span>
                      ) : (
                        <span>{'text' in item ? item.text : ''}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-500">
                {isArabic ? 'اتمرّن على' : 'Practise'}
              </p>
              <ul className="mt-1.5 space-y-1">
                {map.study.practice.map(item => (
                  <li key={item} className="list-disc ps-4 text-[11.5px] leading-relaxed text-slate-700 marker:text-slate-300">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-2 border-t border-line pt-4">
            <p className="flex items-center gap-1.5 text-[11px] font-black text-slate-900">
              <TriangleAlert className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              {isArabic ? 'اللي الطلبة بتغلط فيه' : 'Where students go wrong'}
            </p>
            <ul className="space-y-2">
              {map.study.pitfalls.map(pitfall => (
                <li key={pitfall.wrong} className="rounded-xl border border-line bg-surface p-2.5">
                  <p className="text-[11.5px] leading-relaxed text-rose-800">
                    <span className="font-black">{isArabic ? 'الغلط: ' : 'Wrong: '}</span>
                    {pitfall.wrong}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-emerald-800">
                    <span className="font-black">{isArabic ? 'الصح: ' : 'Right: '}</span>
                    {pitfall.right}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-[10px] leading-relaxed text-slate-500">
            {isArabic
              ? `مكتوبة من الدرس نفسه، صفحة ${map.pages[0]} إلى ${map.pages[1]} من الكتاب.`
              : `Written from the lesson itself, pages ${map.pages[0]} to ${map.pages[1]}.`}
          </p>
        </div>
      )}
    </section>
  );
};

export default LessonMapPanel;
