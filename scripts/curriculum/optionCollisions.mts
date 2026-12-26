/**
 * أي أسئلة الاختيار من متعدد عندها خيارين بيتساووا بعد تجاهل الرموز، بعد
 * استثناء اللي مسجّلين في overrides.json.
 *
 * السبب: كتاب مطبوع أحيانًا بيطبع الخيارين متساويين فعلًا بعد التطبيع (يعني
 * `{4}` و`{−4}`، أو `F + 5` و`F − 5`). ده مش خطأ في البنك، فالمعرّف بيتسجّل
 * في `optionsCollapseAllowedQuestions` بدل ما نلمس نص الخيار. الأداتين
 * (validate_bank.py وcheck_banks.mts) لازم يقرأوا نفس الملف، وإلا بيختلفوا
 * على نفس البنك.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collidingOptions } from '../../src/lib/questions.ts';
import type { QuestionBank } from '../../src/lib/questions.ts';

export const OVERRIDES_PATH = ['src', 'data', 'ministry', 'overrides.json'];

/** معرّفات الأسئلة المسموح لها تطبع خيارين متساويين بعد التطبيع. */
export const allowedCollisionIds = (root: string = process.cwd()): Set<string> => {
  const file = join(root, ...OVERRIDES_PATH);
  if (!existsSync(file)) return new Set();
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
      optionsCollapseAllowedQuestions?: unknown;
    };
    const list = parsed.optionsCollapseAllowedQuestions;
    if (!Array.isArray(list)) return new Set();
    return new Set(list.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
};

export type UnallowedCollision = { id: string; pairs: string[] };

/** الأسئلة المتصادمة اللي مش مسموح لها، ومع كل واحد الخيارين المتساويين. */
export const unallowedCollisions = (
  bank: QuestionBank,
  allowed: Set<string>,
): UnallowedCollision[] => {
  const out: UnallowedCollision[] = [];
  for (const q of bank.questions ?? []) {
    if (allowed.has(q.id)) continue;
    const pairs = collidingOptions(q.options);
    if (pairs.length) out.push({ id: q.id, pairs });
  }
  return out;
};
