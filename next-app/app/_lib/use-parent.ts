'use client';

/**
 * حساب ولي الأمر الحالي: اشتراك لحظي على مستند `parents/{uid}`.
 * نفس نمط `useCurrentStudent` — الاشتراك بيبدأ بعد حسم الجلسة بس.
 */
import { useEffect, useState } from 'react';
import { subscribeParentAccount } from '../../../src/lib/parentsService';
import { useSession } from '../session';
import type { ParentAccount } from '../../../src/types';

export const useParentAccount = () => {
  const { status, session } = useSession();
  const uid = session?.role === 'PARENT' ? session.uid : null;
  const [parent, setParent] = useState<ParentAccount | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (status !== 'ready' || !uid) {
      setParent(null);
      setLoaded(status === 'ready');
      return;
    }
    setLoaded(false);
    return subscribeParentAccount(
      uid,
      account => {
        setParent(account);
        setLoaded(true);
      },
      () => setLoaded(true)
    );
  }, [status, uid]);

  return { parent, loaded };
};
