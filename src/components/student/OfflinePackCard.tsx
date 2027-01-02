import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Trash2, WifiOff } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import type { BankMeta, HiddenByLesson } from '../../lib/questionIndex';
import {
  MANIFEST_URL,
  buildOfflinePack,
  cachedPackUrls,
  clearPackRecord,
  deletePackUrls,
  downloadOfflinePack,
  formatBytes,
  freeStorageBytes,
  packCacheSupported,
  packExceedsFreeStorage,
  readPackRecord,
  storageEstimate,
  writePackRecord,
  type PackProgress,
  type PackRecord,
  type PackSource,
  type StorageEstimateLike
} from '../../lib/offlinePacks';
import { dirProps } from '../../lib/bidi';
import { formatDateAr } from '../../lib/planEngine';
import type { MistakeEntry, QuizResult, StudySession } from '../../types';

interface Props {
  isArabic: boolean;
  /** بنوك الطالب بعد الفلترة، زي ما شاشة الأسئلة بتعرضها */
  metas: BankMeta[];
  sessions: StudySession[];
  /** النهاردة YYYY-MM-DD بتوقيت الطالب */
  today: string;
  stageId?: string;
  hiddenByLesson?: HiddenByLesson;
  studentId?: string | null;
  mistakes?: MistakeEntry[] | null;
  quizResults?: QuizResult[] | null;
  /**
   * الدروس الضعيفة تدخل الحزمة؟ true بس لو الضعف بيظهر للطالب نفسه
   * (`weaknessAudience`). لو ولي الأمر هو اللي بيشوفه، بتفضل بره خالص.
   */
  includeWeakLessons: boolean;
  /** حد أسئلة الدرس في باقة الطالب (`PLAN_LIMITS.maxQuestionsPerLesson`) */
  perLessonCap?: number;
}

/**
 * كارت «أسئلة الأسبوع من غير نت»: بيوري الطالب إيه اللي هيتنزّل وحجمه
 * قبل ما يدوس، وبينزّل بنوك دروسه الجاية في كاش الجهاز، وبيقول بصراحة
 * إيه اللي وصل وإيه اللي فشل. الحذف والتحديث من نفس الكارت.
 */
export const OfflinePackCard: React.FC<Props> = ({
  isArabic,
  metas,
  sessions,
  today,
  stageId,
  hiddenByLesson,
  studentId,
  mistakes,
  quizResults,
  includeWeakLessons,
  perLessonCap
}) => {
  const pack = useMemo(
    () =>
      buildOfflinePack({
        metas,
        sessions,
        mistakes,
        quizResults,
        includeWeakLessons,
        hiddenByLesson,
        stageId,
        today,
        perLessonCap
      }),
    [metas, sessions, mistakes, quizResults, includeWeakLessons, hiddenByLesson, stageId, today, perLessonCap]
  );
  const packUrls = useMemo(() => [MANIFEST_URL, ...pack.files.map(file => file.url)], [pack]);
  const packUrlsKey = packUrls.join('|');
  const supported = packCacheSupported();

  /**
   * مالك النسخة = uid بتاع Firebase Auth (مش معرّف ملف الطالب).
   * ليش؟ لأن هوية الحساب عند السيرفر هي الـID token (_uid)، والـservice worker
   * بيقارن الهيدر بيه. لو استعملنا معرّف ملف الطالب، فالطلاب القدامى
   * (ملفهم اتعمل قبل نظام الحسابات) هيبقى عندهم معرّف مختلف عن الـuid،
   * فالنسخة المخزّنة بتتعتبر «ملكها حد تاني» وبتتشال. من غير uid ⇒ قفل افتراضي.
   */
  const [ownerUid, setOwnerUid] = useState<string | null>(null);
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => setOwnerUid(user?.uid ?? null));
    return () => unsubscribe();
  }, []);

  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [cached, setCached] = useState<Set<string> | null>(null);
  const [record, setRecord] = useState<PackRecord | null>(null);
  const [estimate, setEstimate] = useState<StorageEstimateLike | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState<PackProgress | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // سيب الشاشة في النص: التنزيل بيقف، واللي اتخزن بيفضل وبيتقال جزئي
  useEffect(() => () => abortRef.current?.abort(), []);

  const refreshState = useCallback(async () => {
    setRecord(readPackRecord(studentId));
    setEstimate(await storageEstimate());
    setCached(await cachedPackUrls(packUrls));
    // packUrlsKey هو هوية القايمة، المصفوفة نفسها بتتولد كل رندر
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId, packUrlsKey]);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const ready = pack.files.length > 0 && cached !== null && packUrls.every(url => cached.has(url));
  const partial =
    !ready && cached !== null && packUrls.some(url => cached.has(url));
  const hasStored = ready || partial || (record?.urls.length ?? 0) > 0;
  const freeBytes = freeStorageBytes(estimate);
  const tooBig = packExceedsFreeStorage(estimate, pack.totalBytes);

  const download = async () => {
    if (downloading || pack.files.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloading(true);
    setNotice(null);
    setConfirmDelete(false);
    setProgress(null);
    try {
      const result = await downloadOfflinePack(pack, {
        signal: controller.signal,
        onProgress: setProgress,
        // ملكية النسخة: من غيرها النسخة بتتخزّن من غير إجابات (قفل افتراضي)
        ownerUid
      });
      if (!result.cancelled && result.storedUrls.length > 0) {
        const urls = [...new Set([...(record?.urls ?? []), ...result.storedUrls])];
        const next: PackRecord = {
          downloadedAt: new Date().toISOString(),
          urls,
          lessonCount: pack.lessonCount,
          bytes: pack.totalBytes
        };
        writePackRecord(studentId, next);
        setRecord(next);
      }
      const failedBanks = result.failed.filter(failure => failure.kind !== 'image').length;
      const failedImages = result.failed.filter(failure => failure.kind === 'image').length;
      if (result.cancelled) {
        setNotice(
          isArabic
            ? `وقّفنا التنزيل. اللي وصل ${result.banksStored} من ${result.banksTotal} كتاب وفضل على الجهاز، وكمّل في أي وقت وانت عندك نت.`
            : `Download stopped. ${result.banksStored} of ${result.banksTotal} books are on the device, and you can finish any time you are online.`
        );
      } else if (failedBanks > 0) {
        setNotice(
          isArabic
            ? `نزل ${result.banksStored} من ${result.banksTotal} كتاب، و${failedBanks} ما نزلش. اللي نزل بيفتح من غير نت، وجرّب تاني لما النت يثبت عشان الباقي.`
            : `${result.banksStored} of ${result.banksTotal} books downloaded and ${failedBanks} did not. What downloaded opens offline; try again on a steadier connection for the rest.`
        );
      } else if (failedImages > 0) {
        setNotice(
          isArabic
            ? `الحزمة نزلت والدروس بتفتح من غير نت، بس ${failedImages} صورة من صور الأسئلة ما نزلتش. السؤال نفسه موجود، وصورته ممكن ما تظهرش أوفلاين.`
            : `The pack downloaded and the lessons open offline, but ${failedImages} question images did not. The questions are there; their images may not show offline.`
        );
      } else {
        setNotice(
          isArabic
            ? `خلاص، ${pack.lessonCount} درس على جهازك وبيفتحوا من غير نت.`
            : `Done. ${pack.lessonCount} lessons are on your device and open offline.`
        );
      }
    } finally {
      setDownloading(false);
      setProgress(null);
      abortRef.current = null;
      void refreshState();
    }
  };

  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    setNotice(null);
    try {
      const urls = [...new Set([...packUrls, ...(record?.urls ?? [])])];
      await deletePackUrls(urls);
      clearPackRecord(studentId);
      setRecord(null);
      setConfirmDelete(false);
      setNotice(
        isArabic
          ? 'اتحذفت الحزمة من الجهاز. لو فتحت درس وانت عندك نت هيتنزّل عادي زي قبل كده.'
          : 'The pack is deleted from this device. Opening a lesson while online downloads it as usual.'
      );
    } finally {
      setDeleting(false);
      void refreshState();
    }
  };

  const sourceLabel = (source: PackSource, date?: string): string => {
    const when = date ? (isArabic ? formatDateAr(date) : date) : '';
    if (source === 'plan') return isArabic ? `من خطتك${when ? ` · ${when}` : ''}` : `From your plan${when ? ` · ${when}` : ''}`;
    if (source === 'mistake') return isArabic ? `دفتر الأخطاء${when ? ` · إعادة ${when}` : ''}` : `Mistake notebook${when ? ` · retry ${when}` : ''}`;
    return isArabic ? 'محتاج شغل' : 'Needs work';
  };

  const includedParts: string[] = [];
  if (pack.sourceCounts.plan > 0) {
    includedParts.push(isArabic ? `دروس خطتك الجاية 7 أيام (${pack.sourceCounts.plan})` : `your plan for the next 7 days (${pack.sourceCounts.plan})`);
  }
  if (pack.sourceCounts.mistake > 0) {
    includedParts.push(isArabic ? `دروس دفتر الأخطاء (${pack.sourceCounts.mistake})` : `mistake notebook lessons (${pack.sourceCounts.mistake})`);
  }
  if (pack.sourceCounts.weak > 0) {
    includedParts.push(isArabic ? `دروس محتاجة شغل (${pack.sourceCounts.weak})` : `lessons that need work (${pack.sourceCounts.weak})`);
  }

  const lastDownloaded = record
    ? new Date(record.downloadedAt).toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB', {
        day: 'numeric',
        month: 'long'
      })
    : null;

  return (
    <section
      aria-labelledby="offline-pack-title"
      className="rounded-2xl border border-line bg-surface-raised p-4 space-y-3"
    >
      <div className="flex items-start gap-2">
        <WifiOff className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="offline-pack-title" className="text-xs font-black text-slate-800">
            {isArabic ? 'أسئلة الأسبوع من غير نت' : "This week's questions, offline"}
          </h2>
          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
            {pack.files.length === 0
              ? isArabic
                ? 'مفيش دروس في خطتك الجاية 7 أيام عندها أسئلة جاهزة، ولا دروس في دفتر الأخطاء. أول ما يبقى فيه، الحزمة هتظهر هنا جاهزة للتنزيل.'
                : 'No lessons in your next 7 days have ready questions yet, and your mistake notebook is empty. When there are, the pack will be ready to download here.'
              : isArabic
                ? `نزّلها مرة وانت عندك نت، وبعدها أسئلة الدروس دي بتفتح من غير نت خالص: ${includedParts.join(' + ')}.`
                : `Download once while you are online, then these lessons open with no connection at all: ${includedParts.join(' + ')}.`}
          </p>
        </div>
      </div>

      {pack.files.length > 0 && (
        <>
          <p className="text-[11px] text-slate-600">
            {isArabic
              ? `${pack.lessonCount} درس في ${pack.files.length} كتاب · ${pack.questionCount} سؤال${
                  pack.totalBytes !== null ? ` · حجم البنوك حوالي ${formatBytes(pack.totalBytes, true)}` : ''
                }`
              : `${pack.lessonCount} lessons in ${pack.files.length} books · ${pack.questionCount} questions${
                  pack.totalBytes !== null ? ` · banks are about ${formatBytes(pack.totalBytes, false)}` : ''
                }`}
          </p>
          {pack.truncated && (
            <p className="text-[11px] text-amber-800">
              {isArabic
                ? 'الحزمة وصلت لحدها، ففيه دروس براها المرة دي. نزّلها تاني الأسبوع الجاي وهتتحدث بدروسه.'
                : 'The pack hit its limit, so some lessons are outside it this time. Download again next week and it updates with that week.'}
            </p>
          )}

          <p role="status" className="text-[11px] flex items-center gap-1.5">
            {cached === null ? (
              <span className="text-slate-500">{isArabic ? 'بنشوف إيه اللي على الجهاز…' : 'Checking what is on this device…'}</span>
            ) : ready ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-800 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {isArabic
                  ? `جاهزة على الجهاز وبتفتح من غير نت${lastDownloaded ? ` · آخر تنزيل ${lastDownloaded}` : ''}.`
                  : `Ready on this device and opens offline${lastDownloaded ? ` · last downloaded ${lastDownloaded}` : ''}.`}
              </span>
            ) : partial ? (
              <span className="text-amber-800 font-bold">
                {isArabic
                  ? 'جزء من الحزمة على الجهاز وجزء لسه. كمّل التنزيل وانت عندك نت.'
                  : 'Part of the pack is on this device and part is not. Finish the download while you are online.'}
              </span>
            ) : (
              <span className="text-slate-500">
                {isArabic ? 'لسه ما نزلتش على الجهاز ده.' : 'Not downloaded on this device yet.'}
              </span>
            )}
          </p>

          {!online && !ready && (
            <p className="text-[11px] text-amber-800">
              {isArabic
                ? 'إنت أوفلاين دلوقتي، والتنزيل محتاج نت. أول ما يرجع نزّلها وخلاص.'
                : 'You are offline now, and downloading needs a connection. Download it as soon as you are back online.'}
            </p>
          )}
          {freeBytes !== null && (
            <p className={`text-[11px] ${tooBig ? 'text-amber-800 font-bold' : 'text-slate-500'}`}>
              {tooBig
                ? isArabic
                  ? `الحزمة أكبر من المساحة الفاضية اللي المتصفح سامح بيها للتطبيق (حوالي ${formatBytes(freeBytes, true)})، فالتنزيل ممكن يفشل. فضّي مساحة الأول.`
                  : `The pack is larger than the free space the browser allows this app (about ${formatBytes(freeBytes, false)}), so the download may fail. Free up space first.`
                : isArabic
                  ? `المساحة الفاضية اللي المتصفح سامح بيها للتطبيق حوالي ${formatBytes(freeBytes, true)}.`
                  : `Free space the browser allows this app: about ${formatBytes(freeBytes, false)}.`}
            </p>
          )}

          <div aria-live="polite" className="space-y-2">
            {downloading && (
              <>
                <p className="text-[11px] text-slate-600">
                  {progress
                    ? isArabic
                      ? `بننزّل… ${progress.done} من ${progress.total} ملف`
                      : `Downloading… ${progress.done} of ${progress.total} files`
                    : isArabic
                      ? 'بنبدأ التنزيل…'
                      : 'Starting the download…'}
                </p>
                <div
                  role="progressbar"
                  aria-label={isArabic ? 'تقدم تنزيل الحزمة' : 'Pack download progress'}
                  aria-valuemin={0}
                  aria-valuemax={progress?.total ?? 1}
                  aria-valuenow={progress?.done ?? 0}
                  className="h-2 rounded-full bg-slate-100 overflow-hidden"
                >
                  <div
                    className="h-full bg-brand-blue transition-[width]"
                    style={{
                      width: `${progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`
                    }}
                  />
                </div>
              </>
            )}
            {notice && !downloading && <p className="text-[11px] text-slate-700 leading-relaxed">{notice}</p>}
          </div>

          {!supported ? (
            <p className="text-[11px] text-slate-500">
              {isArabic
                ? 'متصفحك مش بيدعم تخزين الحزمة على الجهاز. الأسئلة هتشتغل عادي وانت عندك نت.'
                : 'Your browser does not support storing the pack on this device. Questions still work while you are online.'}
            </p>
          ) : downloading ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="min-h-[44px] px-4 rounded-xl border border-line text-xs font-bold text-slate-700"
            >
              {isArabic ? 'وقّف التنزيل' : 'Stop the download'}
            </button>
          ) : confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-700">
                {isArabic ? 'تحذف الحزمة من الجهاز؟ الدروس دي مش هتفتح أوفلاين بعدها.' : 'Delete the pack from this device? These lessons will not open offline after that.'}
              </span>
              <button
                type="button"
                onClick={() => void remove()}
                disabled={deleting}
                className="min-h-[44px] px-4 rounded-xl bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {isArabic ? 'أيوه، احذف' : 'Yes, delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[44px] px-4 rounded-xl border border-line text-xs font-bold text-slate-700"
              >
                {isArabic ? 'لأ، خليها' : 'No, keep it'}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void download()}
                disabled={!online}
                className="min-h-[44px] px-4 rounded-xl bg-brand-blue text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {ready ? (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {ready
                  ? isArabic
                    ? 'حدّث الحزمة'
                    : 'Update the pack'
                  : partial
                    ? isArabic
                      ? 'كمّل التنزيل'
                      : 'Finish the download'
                    : isArabic
                      ? 'نزّل الحزمة'
                      : 'Download the pack'}
              </button>
              {hasStored && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[44px] px-4 rounded-xl border border-line text-xs font-bold text-rose-700 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {isArabic ? 'احذف من الجهاز' : 'Delete from device'}
                </button>
              )}
            </div>
          )}

          <details className="group">
            <summary className="min-h-[44px] flex items-center text-[11px] font-bold text-brand-blue-dark cursor-pointer">
              {isArabic ? 'إيه اللي جوه الحزمة؟' : 'What is in the pack?'}
            </summary>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {pack.files.flatMap(file =>
                file.lessons.map(lesson => (
                  <li key={lesson.lessonId} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="text-xs text-slate-700 min-w-0 break-words" {...dirProps(lesson.title)}>
                      {lesson.title}
                    </span>
                    <span className="text-[11px] text-slate-500 text-end shrink-0">
                      {sourceLabel(lesson.source, lesson.date)}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </details>
        </>
      )}
    </section>
  );
};
