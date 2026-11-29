import { collection, onSnapshot, Timestamp } from 'firebase/firestore';
import { auth, db } from './firebase';

export function subscribeToVerifiedCourseAccess(
  studentUid: string,
  onChange: (courseIds: string[]) => void,
  onError: (error: Error) => void,
): () => void {
  if (!auth.currentUser || auth.currentUser.uid !== studentUid) {
    throw new Error('La sesión no coincide con el estudiante.');
  }
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let entries: { id: string; active: boolean; expiresAt?: number }[] = [];

  const clearExpiryTimer = () => {
    if (expiryTimer !== undefined) clearTimeout(expiryTimer);
    expiryTimer = undefined;
  };
  const publishAccess = () => {
    clearExpiryTimer();
    const now = Date.now();
    const active = entries.filter(entry => entry.active && (entry.expiresAt === undefined || entry.expiresAt > now));
    onChange(active.map(entry => entry.id));
    const expirations = active.flatMap(entry => entry.expiresAt === undefined ? [] : [entry.expiresAt]);
    if (expirations.length) {
      const delay = Math.min(Math.max(1, Math.min(...expirations) - now), 2147483647);
      expiryTimer = setTimeout(publishAccess, delay);
    }
  };
  const fail = (error: Error) => {
    clearExpiryTimer();
    entries = [];
    onError(error);
  };
  const unsubscribe = onSnapshot(
    collection(db, 'students', studentUid, 'course_access'),
    { includeMetadataChanges: true },
    snapshot => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        fail(new Error('No se pudieron confirmar tus matrículas con el servidor.'));
        return;
      }
      const nextEntries: typeof entries = [];
      for (const access of snapshot.docs) {
        const data = access.data();
        const active: unknown = data.active;
        const expiresAt: unknown = data.expiresAt;
        if (typeof active !== 'boolean' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(access.id) ||
            (expiresAt !== undefined && !(expiresAt instanceof Timestamp))) {
          fail(new Error('Una matrícula contiene datos inválidos. Contacta con la academia.'));
          return;
        }
        nextEntries.push({ id: access.id, active, expiresAt: expiresAt instanceof Timestamp ? expiresAt.toMillis() : undefined });
      }
      entries = nextEntries;
      publishAccess();
    },
    fail,
  );
  return () => {
    clearExpiryTimer();
    unsubscribe();
  };
}
