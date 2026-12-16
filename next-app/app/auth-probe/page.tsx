'use client';

/**
 * صفحة تشخيص مؤقتة: بتنادي Firebase Auth مباشرة (من غير منطق التطبيق) وبتعرض
 * الرد زي ما هو. الغرض إثبات إن SDK بيتهيّأ على العميل في Next وبيرد.
 */
import { useEffect, useState } from 'react';
import { signInWithEmailAndPassword, getAuth } from 'firebase/auth';
import { app, firebaseConfig } from '../../../src/lib/firebase';

export default function AuthProbe() {
  const [result, setResult] = useState<string>('running...');

  useEffect(() => {
    let live = true;
    const started = Date.now();
    signInWithEmailAndPassword(getAuth(app), 'probe@example.invalid', 'wrong-password-123')
      .then(cred => { if (live) setResult('UNEXPECTED SUCCESS: ' + cred.user.uid); })
      .catch(err => { if (live) setResult(JSON.stringify({ code: err?.code, message: err?.message, ms: Date.now() - started }, null, 2)); });
    return () => { live = false; };
  }, []);

  return (
    <main className="p-6 max-w-2xl mx-auto space-y-4">
      <h1 className="text-sm font-black">auth probe (raw SDK)</h1>
      <p className="text-[11px] text-slate-500">
        projectId: {firebaseConfig.projectId} · authDomain: {firebaseConfig.authDomain}
      </p>
      <pre id="probe-result" className="text-[11px] whitespace-pre-wrap rounded-xl border border-line bg-surface p-3">
        {result}
      </pre>
    </main>
  );
}
