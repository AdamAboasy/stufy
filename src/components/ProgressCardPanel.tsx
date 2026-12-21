import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import type { QuizResult, StudySession } from '../types';
import {
  buildProgressCard,
  progressCardLines,
  progressCardShareText,
  type ProgressCard,
  type ProgressCardAudience
} from '../lib/progressCard';
import { whatsappShareUrl } from '../lib/parentAccount';

/**
 * «بطاقة تقدم الأسبوع»: صورة PNG بتترسم على الجهاز (canvas) من أرقام
 * الطالب الحقيقية، والطالب أو ولي أمره هو اللي يختار يبعتها لمين.
 * مفيش خدمة خارجية ولا خطوط جديدة: خط التطبيق نفسه (IBM Plex Sans
 * Arabic / Cairo المستضافة عندنا) وألوان DESIGN.md الصلبة من غير
 * تدرجات ولا توهج. قاعدة الدرجات في progressCard.ts: بطاقة الطالب
 * من غير درجات لما تقارير ولي الأمر في باقته.
 */

const CARD_W = 1080;
const CARD_H = 1350;
// ألوان DESIGN.md: خلفية #F7F8FB، حبر #0F172A، أزرق #2563EB وغامقه #1D4ED8
const BG = '#F7F8FB';
const INK = '#0F172A';
const BLUE = '#2563EB';
const BLUE_DARK = '#1D4ED8';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const FONT = '"IBM Plex Sans Arabic", Cairo, system-ui, sans-serif';

const roundRect = (
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

/** لفّ نص طويل (أسماء مواد) على سطرين بالكتير جوّه عرض البطاقة */
const wrapValue = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] => {
  if (ctx.measureText(text).width <= maxWidth) return [text];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === 2) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < 2) lines.push(current);
  return lines.length ? lines : [text];
};

const drawCard = (canvas: HTMLCanvasElement, card: ProgressCard, isArabic: boolean) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rtl = isArabic;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const edge = rtl ? CARD_W - 90 : 90;
  ctx.textAlign = rtl ? 'right' : 'left';

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // شريط عنوان كحلي صلب: هوية البطاقة من غير زينة
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, CARD_W, 300);
  ctx.fillStyle = BLUE;
  ctx.fillRect(0, 300, CARD_W, 10);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 76px ${FONT}`;
  ctx.fillText(isArabic ? 'تقدم الأسبوع' : 'Weekly progress', edge, 150);
  const who = [card.studentName, card.stageLabel].filter(Boolean).join(' · ');
  if (who) {
    ctx.font = `400 44px ${FONT}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(who, edge, 228);
  }

  // كارت أبيض للسطور
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  roundRect(ctx, 60, 370, CARD_W - 120, 820, 36);
  ctx.fill();
  ctx.stroke();

  const lines = progressCardLines(card, isArabic);
  const innerEdge = rtl ? CARD_W - 130 : 130;
  // ارتفاع السطر بيتحسب من عدد السطور الفعلي، فسبع سطور ما تطلعش بره الكارت
  const rowH = Math.floor((820 - 90) / Math.max(1, lines.length));
  const valueSize = lines.length >= 6 ? 50 : 60;
  lines.forEach((line, i) => {
    const top = 370 + 58 + i * rowH;
    ctx.fillStyle = MUTED;
    ctx.font = `400 36px ${FONT}`;
    ctx.fillText(line.label, innerEdge, top);
    ctx.fillStyle = INK;
    ctx.font = `700 ${valueSize}px ${FONT}`;
    const wrapped = wrapValue(ctx, line.value, CARD_W - 260);
    if (wrapped.length > 1) ctx.font = `700 44px ${FONT}`;
    wrapped.forEach((part, j) => ctx.fillText(part, innerEdge, top + 62 + j * 52));
    if (i < lines.length - 1) {
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(130, top + rowH - 16);
      ctx.lineTo(CARD_W - 130, top + rowH - 16);
      ctx.stroke();
    }
  });

  ctx.fillStyle = BLUE_DARK;
  ctx.font = `700 42px ${FONT}`;
  ctx.fillText(isArabic ? 'مخطط الدراسة الذكي SSP' : 'Smart Study Planner SSP', edge, CARD_H - 80);
};

interface ProgressCardPanelProps {
  sessions: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  today: string;
  isArabic: boolean;
  daysOff?: number[];
  examDate?: string | null;
  /** مين اللي بيولّد البطاقة من الشاشة دي */
  audience: ProgressCardAudience;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ */
  guardianReportingInPlan: boolean;
  studentName?: string;
  stageLabel?: string;
}

export const ProgressCardPanel: React.FC<ProgressCardPanelProps> = ({
  sessions,
  quizResults,
  today,
  isArabic,
  daysOff = [],
  examDate,
  audience,
  guardianReportingInPlan,
  studentName,
  stageLabel
}) => {
  const card = useMemo(
    () =>
      buildProgressCard({
        sessions,
        quizResults,
        today,
        daysOff,
        examDate,
        audience,
        guardianReportingInPlan,
        studentName,
        stageLabel
      }),
    [sessions, quizResults, today, daysOff, examDate, audience, guardianReportingInPlan, studentName, stageLabel]
  );
  const shareText = useMemo(() => progressCardShareText(card, isArabic), [card, isArabic]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [notice, setNotice] = useState('');
  const [canShare] = useState(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || card.status !== 'ready') return;
    let cancelled = false;
    // خط التطبيق المستضاف لازم يكون جاهز قبل الرسم، وإلا العربي يترسم بخط بديل
    const ready = typeof document !== 'undefined' && document.fonts
      ? document.fonts.ready
      : Promise.resolve();
    ready.then(() => {
      if (!cancelled && canvasRef.current) drawCard(canvasRef.current, card, isArabic);
    }).catch(() => {
      if (!cancelled && canvasRef.current) drawCard(canvasRef.current, card, isArabic);
    });
    return () => {
      cancelled = true;
    };
  }, [card, isArabic]);

  const fileName = `ssp-progress-${card.weekStart || today}.png`;

  const canvasBlob = (): Promise<Blob | null> =>
    new Promise(resolve => {
      const canvas = canvasRef.current;
      if (!canvas) return resolve(null);
      drawCard(canvas, card, isArabic);
      canvas.toBlob(blob => resolve(blob), 'image/png');
    });

  const onDownload = async () => {
    const blob = await canvasBlob();
    if (!blob) {
      setNotice(isArabic ? 'الصورة ما اتعملتش. جرّب تاني.' : 'The image could not be made. Try again.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(isArabic ? 'الصورة نزلت على جهازك.' : 'The image was downloaded to your device.');
  };

  const onShare = async () => {
    try {
      const blob = await canvasBlob();
      const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null;
      if (file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: isArabic ? 'تقدم الأسبوع' : 'Weekly progress',
          text: shareText,
          files: [file]
        });
      } else {
        await navigator.share({
          title: isArabic ? 'تقدم الأسبوع' : 'Weekly progress',
          text: shareText
        });
      }
    } catch {
      // المستخدم لغى المشاركة من نافذة النظام، مفيش حاجة تتعمل
    }
  };

  const emptyText =
    card.status === 'no-plan'
      ? isArabic
        ? 'لسه مفيش خطة مذاكرة، فمفيش بطاقة تقدم دلوقتي. اعمل خطتك وخلّص أول جلسة، والبطاقة هتظهر بأرقامك الحقيقية.'
        : 'No study plan yet, so there is no progress card. Build your plan and finish a first session, and the card will appear with your real numbers.'
      : isArabic
        ? card.weekTotal > 0
          ? `الأسبوع ده فيه ${card.weekTotal} جلسة في خطتك ولسه ما خلصتش ولا واحدة، فمفيش بطاقة تتشارك دلوقتي. خلّص أول جلسة وهتظهر هنا.`
          : 'مفيش جلسات في خطتك الأسبوع ده، فمفيش بطاقة تتشارك دلوقتي.'
        : card.weekTotal > 0
          ? `Your plan has ${card.weekTotal} sessions this week and none are finished yet, so there is no card to share. Finish the first one and it will appear here.`
          : 'No sessions in your plan this week, so there is no card to share yet.';

  return (
    <section
      className="panel rounded-3xl border border-slate-200 p-5 space-y-3"
      aria-labelledby="progress-card-title"
    >
      <div>
        <h3 id="progress-card-title" className="text-sm font-bold text-slate-900">
          {isArabic ? 'بطاقة تقدم الأسبوع' : 'Weekly progress card'}
        </h3>
        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
          {card.status === 'ready'
            ? isArabic
              ? 'صورة بأرقام أسبوعك الحقيقية من خطتك. نزّلها أو شاركها، وإنت اللي تختار تبعتها لمين.'
              : 'An image with your real weekly numbers from your plan. Download or share it; you choose who receives it.'
            : emptyText}
        </p>
      </div>

      {card.status === 'ready' && (
        <>
          <canvas
            ref={canvasRef}
            width={CARD_W}
            height={CARD_H}
            role="img"
            aria-label={shareText}
            className="w-full max-w-[320px] h-auto rounded-2xl border border-slate-200"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onDownload}
              aria-label={isArabic ? 'نزّل صورة بطاقة تقدم الأسبوع' : 'Download the weekly progress card image'}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold flex items-center gap-2"
            >
              <Download aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'نزّل الصورة' : 'Download image'}
            </button>
            {canShare && (
              <button
                type="button"
                onClick={onShare}
                aria-label={isArabic ? 'شارك بطاقة تقدم الأسبوع' : 'Share the weekly progress card'}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
              >
                <Share2 aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                {isArabic ? 'شارك البطاقة' : 'Share card'}
              </button>
            )}
            <a
              href={whatsappShareUrl(shareText)}
              target="_blank"
              rel="noreferrer"
              aria-label={isArabic ? 'ابعت تقدم الأسبوع واتساب كنص' : 'Send weekly progress on WhatsApp as text'}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
            >
              {isArabic ? 'ابعتها واتساب' : 'Send on WhatsApp'}
            </a>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isArabic
              ? 'المشاركة بتفتح نافذة النظام بالصورة لو جهازك بيدعمها، وإلا بالنص. الواتساب بيفتح النص جاهز من غير رقم، وإنت اللي تختار تبعته لمين.'
              : 'Share opens your system sheet with the image if your device supports it, otherwise with text. WhatsApp opens the text ready-made with no number; you choose who receives it.'}
          </p>
          {notice && (
            <p role="status" className="text-[11px] font-semibold text-slate-600">
              {notice}
            </p>
          )}
        </>
      )}
    </section>
  );
};
