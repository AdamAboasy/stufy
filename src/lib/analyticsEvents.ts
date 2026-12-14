/**
 * عقد الأحداث — منطق نقي بيتختبر من غير Firebase.
 * القائمة البيضاء هنا هي اللي بتمنع أي بيانات شخصية إنها تتسرّب لحدث.
 */

export type AnalyticsEvent =
  | 'entry_view'
  | 'signup_start'
  | 'signup_step'
  | 'signup_error'
  | 'account_created'
  | 'trial_started'
  | 'plan_created'
  | 'plan_infeasible'
  | 'session_started'
  | 'session_done'
  | 'return_d1'
  | 'plans_opened';

/** المعاملات المسموحة لكل حدث — أي مفتاح غير ده بيتمسح */
export const EVENT_PARAMS: Record<AnalyticsEvent, readonly string[]> = {
  entry_view: ['lang'],
  signup_start: ['lang'],
  signup_step: ['step', 'lang'],
  signup_error: ['step', 'kind'],
  account_created: ['plan', 'months', 'stage'],
  trial_started: ['plan'],
  plan_created: ['subjects', 'hours'],
  plan_infeasible: ['subjects', 'hours', 'needed_hours'],
  session_started: ['subject', 'minutes'],
  session_done: ['subject', 'minutes', 'completed'],
  return_d1: ['days_since'],
  plans_opened: ['from']
};

/** بينقّي المعاملات: بس اللي في القائمة البيضاء، وبس قيم بسيطة */
export const cleanParams = (
  event: AnalyticsEvent,
  params?: Record<string, unknown>
): Record<string, string | number | boolean> => {
  if (!params) return {};
  const allowed = EVENT_PARAMS[event] || [];
  const out: Record<string, string | number | boolean> = {};
  for (const key of allowed) {
    const value = params[key];
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = typeof value === 'string' ? value.slice(0, 60) : value;
    }
  }
  return out;
};

