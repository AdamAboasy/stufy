'use client';

/**
 * ملف الطالب الحالي: اشتراك لحظي على مستنده، ومخزّن في كاش TanStack Query.
 * الاشتراك بيبدأ بعد حسم الجلسة بس (نفس قاعدة باقي الاستعلامات).
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { subscribeStudentById } from '../../../src/lib/studentsService';
import { useSession } from '../session';
import type { Student } from '../../../src/types';

export const useCurrentStudent = () => {
  const client = useQueryClient();
  const { status, session } = useSession();
  const studentId = session?.studentId || session?.uid || null;
  const key = useMemo(() => ['student', studentId] as const, [studentId]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (status !== 'ready' || !studentId) {
      return;
    }
    return subscribeStudentById(
      studentId,
      student => {
        setError(null);
        client.setQueryData(key, student);
      },
      err => setError((err as { code?: string })?.code || String(err))
    );
  }, [client, key, status, studentId]);

  useEffect(() => {
    if (status === 'ready' && !studentId) client.removeQueries({ queryKey: ['student'] });
  }, [client, status, studentId]);

  const query = useQuery<Student | null>({
    queryKey: key,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity
  });

  return { student: query.data ?? null, loaded: query.data !== undefined, error, studentId };
};
