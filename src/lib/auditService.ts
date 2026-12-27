/**
 * سجل التدقيق على Firestore (إضافة فقط)
 * Append-only audit trail shared across devices.
 *
 * «إضافة فقط» Taken literally: the write is a plain `setDoc` (no merge), so a
 * document id that already exists can only ever become an **update** — and
 * `firestore.rules` says `allow update: if false` for `auditLogs`. So an
 * existing entry can be neither overwritten nor merged into: once it exists it
 * is final. The previous call merged the fields into whatever was already
 * there: on a doc id collision it became an update, was rejected by the rules,
 * and the failure was swallowed — the entry silently vanished.
 */
import { collection, doc, setDoc, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { db, COLLECTIONS } from './firebase';
import { AuditLog } from '../types';
import { newAuditLogId } from './ids';

export { newAuditLogId } from './ids';

export const pushAuditLog = async (log: AuditLog): Promise<boolean> => {
  try {
    await setDoc(doc(db, COLLECTIONS.auditLogs, log.id), log);
    return true;
  } catch (error) {
    console.warn('[audit] push failed', error);
    return false;
  }
};

export const subscribeAuditLogs = (
  onData: (logs: AuditLog[]) => void,
  onError?: (error: unknown) => void
): (() => void) =>
  onSnapshot(
    query(collection(db, COLLECTIONS.auditLogs), orderBy('timestamp', 'desc'), limit(300)),
    snapshot => onData(snapshot.docs.map(d => ({ ...(d.data() as AuditLog), id: d.id }))),
    error => onError?.(error)
  );
