/**
 * عداد «اتأكد» — الفجوة 1 من خطة التنفيذ (ديسمبر 2026).
 * ================================================================
 * سؤال «اتأكد» = مدرس فتحه ووافق عليه (`approved`) أو عدّله (`edited`).
 * مشكلة (`flagged`) أو طلب حذف (`delete_requested`) لسه محسوبين «مافيش» —
 * لحد ما حد يرجع لهم.
 *
 * القاعدة نقية (من غير Firebase): مانيفست البنوك بيدّي الإجمالي لكل كتاب،
 * وصفوف المراجعات اللي جاية من `collectionGroup('items')` بتعدّ المؤكَّد.
 * أي كتاب موجود في المراجعات ومش في المانيفست بيتتجاهَل (الإجمالي مصدره
 * المانيفست بس)، والعداد مايعديش فوق إجمالي الكتاب.
 */
import type { Manifest } from './questionIndex';

export interface ReviewProgressInput {
  bookKey: string;
  status: string;
  custom?: boolean;
}

export interface BookReviewProgress {
  bookKey: string;
  /** إجمالي أسئلة الكتاب من المانيفست */
  total: number;
  /** اللي اتأكدوا فعلًا */
  confirmed: number;
  /** المتبقي */
  remaining: number;
  /** 0..100 — مقرّب لدرجة صحيحة */
  percent: number;
}

export interface ReviewProgress {
  total: number;
  confirmed: number;
  percent: number;
  /** كام كتاب وصل 100% */
  booksDone: number;
  books: BookReviewProgress[];
}

/** السؤال اتأكد لو اتفق عليه أو اتعدّل */
export const isConfirmedStatus = (status: string): boolean =>
  status === 'approved' || status === 'edited';

/** بناء العداد من المانيفست + صفوف المراجعات */
export const buildReviewProgress = (
  manifest: Manifest,
  reviews: ReviewProgressInput[]
): ReviewProgress => {
  const confirmedByBook = new Map<string, number>();
  for (const review of reviews) {
    if (review.custom || !isConfirmedStatus(review.status)) continue;
    confirmedByBook.set(review.bookKey, (confirmedByBook.get(review.bookKey) ?? 0) + 1);
  }
  return progressFromCounts(manifest, confirmedByBook);
};

/**
 * نفس البناء من عدّاد جاهز لكل كتاب — بيستخدمه العداد الحيّ بعد ما قرأ
 * `collectionGroup('items')` بتحديد حقول، من غير ما يعيد بناء صف لكل مراجعة.
 */
export const progressFromCounts = (
  manifest: Manifest,
  confirmedByBook: Map<string, number>
): ReviewProgress => {
  const books: BookReviewProgress[] = manifest.banks.map(bank => {
    const confirmed = Math.min(bank.questions, confirmedByBook.get(bank.bookKey) ?? 0);
    return {
      bookKey: bank.bookKey,
      total: bank.questions,
      confirmed,
      remaining: bank.questions - confirmed,
      percent: bank.questions ? Math.round((confirmed / bank.questions) * 100) : 0
    };
  });

  const total = books.reduce((sum, bank) => sum + bank.total, 0);
  const confirmed = books.reduce((sum, bank) => sum + bank.confirmed, 0);
  return {
    total,
    confirmed,
    percent: total ? Math.round((confirmed / total) * 100) : 0,
    booksDone: books.filter(bank => bank.total > 0 && bank.confirmed >= bank.total).length,
    books
  };
};

/** نسبة «اتأكد» لكتب مرحلة واحدة (مثلًا sec-3 اللي قبل أي دفع إعلاني) */
export const stagePercent = (progress: ReviewProgress, stageId: string): { total: number; confirmed: number; percent: number } => {
  const books = progress.books.filter(bank => bank.bookKey.split('|')[1] === stageId);
  const total = books.reduce((sum, bank) => sum + bank.total, 0);
  const confirmed = books.reduce((sum, bank) => sum + bank.confirmed, 0);
  return { total, confirmed, percent: total ? Math.round((confirmed / total) * 100) : 0 };
};
