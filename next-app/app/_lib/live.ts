'use client';

/**
 * بيانات حقيقية من قاعدة البيانات المشتركة، مخزّنة في كاش TanStack Query.
 *
 * الاشتراك اللحظي (onSnapshot) هو اللي بيجيب، والكاش هو اللي بيحفظ — عشان
 * التنقل بين المسارات ما يعملش قراءة جديدة، ولما الاشتراك يفشل بنعرض الخطأ
 * الحقيقي بدل بيانات وهمية.
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { subscribeStudents, type SyncState } from '../../../src/lib/studentsService';
import { subscribeActivationCodes } from '../../../src/lib/activationService';
import { subscribeAuditLogs } from '../../../src/lib/auditService';
import { subscribeHidden } from '../../../src/lib/questionOverrides';
import type { HiddenByLesson } from '../../../src/lib/questionIndex';
import type { AuditLog, GeneratedActivationCode, Student } from '../../../src/types';

const STUDENTS_KEY = ['students'] as const;
const CODES_KEY = ['activation-codes'] as const;
const LOGS_KEY = ['audit-logs'] as const;
const HIDDEN_KEY = ['hidden-questions'] as const;

const errorText = (error: unknown): string => {
  const code = (error as { code?: string })?.code || String(error);
  return code === 'permission-denied'
    ? 'permission-denied: قواعد Firestore مش بتسمح بالقراءة.'
    : code;
};

export const useStudents = () => {
  const client = useQueryClient();
  const [sync, setSync] = useState<SyncState>({ status: 'connecting' });

  useEffect(() => subscribeStudents(list => client.setQueryData(STUDENTS_KEY, list), setSync), [client]);

  const query = useQuery<Student[]>({
    queryKey: STUDENTS_KEY,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity
  });

  return { students: query.data ?? [], loaded: query.data !== undefined, sync };
};

export const useActivationCodes = () => {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      subscribeActivationCodes(
        codes => {
          setError(null);
          client.setQueryData(CODES_KEY, codes);
        },
        err => setError(errorText(err))
      ),
    [client]
  );

  const query = useQuery<GeneratedActivationCode[]>({
    queryKey: CODES_KEY,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity
  });

  return { codes: query.data ?? [], loaded: query.data !== undefined, error };
};

export const useAuditLogs = () => {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      subscribeAuditLogs(
        logs => {
          setError(null);
          client.setQueryData(LOGS_KEY, logs);
        },
        err => setError(errorText(err))
      ),
    [client]
  );

  const query = useQuery<AuditLog[]>({
    queryKey: LOGS_KEY,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity
  });

  return { logs: query.data ?? [], loaded: query.data !== undefined, error };
};

export const useHiddenQuestions = () => {
  const client = useQueryClient();

  useEffect(
    () =>
      subscribeHidden((ids, byLesson) => {
        client.setQueryData(HIDDEN_KEY, { ids, byLesson });
      }),
    [client]
  );

  const query = useQuery<{ ids: Set<string>; byLesson: HiddenByLesson }>({
    queryKey: HIDDEN_KEY,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity
  });

  return {
    hidden: query.data?.ids ?? new Set<string>(),
    hiddenByLesson: query.data?.byLesson ?? new Map()
  };
};
