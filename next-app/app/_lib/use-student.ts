'use client';

/**
 * ملف الطالب الحالي: اشتراك لحظي على مستنده، ومخزّن في كاش TanStack Query.
 * الاشتراك بيبدأ بعد حسم الجلسة بس (نفس قاعدة باقي الاستعلامات).
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { subscribeStudentById } from '../../../src/lib/studentsService';
import { useSession } from '../session';
import type { Student } from '../../../src/types';

export const useCurrentStudent = () => {
  const client = useQueryClient();
  const { status, session } = useSession();
  const studentId = session?.studentId || session?.uid || null;
  const key = ['student', studentId] as const;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== 'ready' || !studentId) {
      if (!studentId) client.removeQueries({ queryKey: key });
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

  const query = useQuery<Student | null>({
    queryKey: key,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity
  });

  return { student: query.data ?? null, loaded: query.data !== undefined, error, studentId };
};
