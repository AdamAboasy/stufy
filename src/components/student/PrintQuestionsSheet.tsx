import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { PrintItem, QuestionSheet } from '../../lib/printableQuestions';
import { sheetCapLine } from '../../lib/printableQuestions';

export const PRINT_PAPER_SRC = '/brand/print-paper.jpg';

interface Props {
  sheet: QuestionSheet;
  title: string;
  isArabic: boolean;
  withAnswers: boolean;
  /** بيتنادى لما الطباعة تخلص أو تتلغي، عشان الورقة تتشال من الصفحة */
  onDone: () => void;
}

/** نستنى الشكل والورقة الخلفية يحمّلوا قبل ما نفتح نافذة الطباعة، وبحد أقصى ثانيتين ونص */
const waitForImages = (root: HTMLElement): Promise<void> => {
  const urls = [PRINT_PAPER_SRC, ...Array.from(root.querySelectorAll('img')).map(i => i.currentSrc || i.src)];
  const loads = urls.map(
    src =>
      new Promise<void>(resolve => {
        const img = new Image();
        img.onload = img.onerror = () => resolve();
        img.src = src;
      })
  );
  return Promise.race([
    Promise.all(loads).then(() => undefined),
    new Promise<void>(resolve => setTimeout(resolve, 2500))
  ]);
};

const shortOptions = (item: PrintItem): boolean => item.options.every(o => o.text.length <= 26);

const Question: React.FC<{ item: PrintItem; isArabic: boolean }> = ({ item, isArabic }) => (
  <li className="pq-item">
    {item.image && <img className="pq-figure" src={item.image} alt="" />}
    {item.passage && (
      <p className="pq-passage" dir={item.dir}>
        {item.passage}
      </p>
    )}
    <p className="pq-prompt" dir={item.dir}>
      <b className="pq-num">{item.n}.</b> {item.prompt}
    </p>
    {item.kind === 'mcq' && (
      <ol className={`pq-opts${shortOptions(item) ? ' pq-opts-2' : ''}`} dir={item.dir}>
        {item.options.map(o => (
          <li key={o.letter + o.text} dir={o.dir}>
            <span className="pq-box" aria-hidden="true" />
            <b>{o.letter}</b> {o.text}
          </li>
        ))}
      </ol>
    )}
    {item.kind === 'blank' && <div className="pq-line" aria-label={isArabic ? 'مكان الإجابة' : 'Answer line'} />}
    {item.kind === 'open' && (
      <>
        <div className="pq-line" />
        <div className="pq-line" />
        <div className="pq-line" />
      </>
    )}
  </li>
);

/**
 * ورقة أسئلة الدرس: بتترسم بره #root وبتظهر في الطباعة بس (قواعد .pq-* في index.css).
 * أول ما تتركّب بتفتح نافذة الطباعة، والطالب يختار منها «حفظ PDF» أو طابعة.
 */
export const PrintQuestionsSheet: React.FC<Props> = ({ sheet, title, isArabic, withAnswers, onDone }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    let cancelled = false;
    const finish = () => doneRef.current();
    window.addEventListener('afterprint', finish, { once: true });
    const root = rootRef.current;
    if (root) {
      void waitForImages(root).then(() => {
        if (!cancelled) window.print();
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener('afterprint', finish);
    };
  }, []);

  const capLine = sheetCapLine(sheet, isArabic);
  const dir = isArabic ? 'rtl' : 'ltr';

  return createPortal(
    <div ref={rootRef} className="pq-sheet" dir={dir} lang={isArabic ? 'ar' : 'en'}>
      <div className="pq-paper" aria-hidden="true" />
      <table className="pq-frame">
        <thead>
          <tr>
            <td className="pq-top" />
          </tr>
        </thead>
        <tfoot>
          <tr>
            <td className="pq-bottom" />
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td className="pq-body">
              <header className="pq-head">
                <h1>{title}</h1>
                <div className="pq-meta">
                  <span>{isArabic ? 'الاسم: ' : 'Name: '}<i className="pq-fill" /></span>
                  <span>{isArabic ? 'التاريخ: ' : 'Date: '}<i className="pq-fill pq-fill-s" /></span>
                  <span>
                    {isArabic ? 'الدرجة: ' : 'Score: '}
                    <i className="pq-fill pq-fill-xs" /> / {sheet.total}
                  </span>
                </div>
                {capLine && <p className="pq-cap">{capLine}</p>}
              </header>

              <ol className="pq-list">
                {sheet.items.map((item, i) => (
                  <React.Fragment key={item.id}>
                    {(i === 0 || sheet.items[i - 1].sectionTitle !== item.sectionTitle) && (
                      <li className="pq-section" aria-hidden="true">{item.sectionTitle}</li>
                    )}
                    <Question item={item} isArabic={isArabic} />
                  </React.Fragment>
                ))}
              </ol>

              {withAnswers && (
                <section className="pq-answers">
                  <h2>{isArabic ? 'ورقة الإجابات' : 'Answer key'}</h2>
                  <p className="pq-note">
                    {isArabic ? 'حل الأسئلة الأول وبعدين راجع إجاباتك.' : 'Solve first, then check your answers.'}
                  </p>
                  <ol className="pq-key">
                    {sheet.items.map(item => (
                      <li key={item.id} dir={item.dir}>
                        <b>{item.n}.</b>{' '}
                        {item.answerLetter ? <b>{item.answerLetter}</b> : null}
                        {item.answerLetter ? ' — ' : ''}
                        {item.answer}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </div>,
    document.body
  );
};
