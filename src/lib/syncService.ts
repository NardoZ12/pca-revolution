import { 
  collection, 
  doc, 
  setDoc, 
  updateDoc, 
  onSnapshot, 
  getDocFromServer,
  getDocs,
  query,
  where,
  arrayUnion,
  serverTimestamp 
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { 
  StudentTaskSubmission, 
  AbsenceJustification, 
  TeacherAnnouncement, 
  LiveTask, 
  LiveClassroomSession,
  ClassroomChatMessage 
} from '../types/instructor';
import {
  INITIAL_STUDENT_SUBMISSIONS,
  INITIAL_ABSENCE_JUSTIFICATIONS,
  INITIAL_TEACHER_ANNOUNCEMENTS
} from '../data/instructorData';
import { findActiveTeacherClassrooms } from './teacherLiveClassrooms.ts';

// Initial tasks seed - Real tasks are created by teachers from their studio
export const INITIAL_TASKS: LiveTask[] = [];

export const INITIAL_CLASSROOM_SESSION: LiveClassroomSession = {
  id: 'live_session_current',
  courseId: '',
  courseTitle: '',
  teacherName: 'Prof. Nardo Zorrilla',
  isLive: false,
  topicTitle: 'Clase Virtual en Vivo',
  viewerCount: 1,
  chatMessages: []
};

// Cross-tab communication channel
let channel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    channel = new BroadcastChannel('pca_live_sync');
  }
} catch {
  // BroadcastChannel not available
}

// Local storage helpers with fallback
function getLocal<T>(key: string, fallback: T): T {
  try {
    const item = localStorage.getItem(`pca_${key}`);
    if (item) {
      const parsed = JSON.parse(item);
      if (key === 'tasks' && Array.isArray(parsed)) {
        return parsed.filter((t: any) => t && t.id !== 'task_001' && t.id !== 'task_002' && t.teacherName !== 'Lic. Adeyri Zorrilla' && !t.id?.startsWith('mock_')) as unknown as T;
      }
      if (key === 'submissions' && Array.isArray(parsed)) {
        return parsed.filter((s: any) => s && s.id !== 'sub_001' && s.id !== 'sub_002' && !s.id?.startsWith('mock_')) as unknown as T;
      }
      if (key === 'justifications' && Array.isArray(parsed)) {
        return parsed.filter((j: any) => j && j.id !== 'just_001' && j.id !== 'just_002' && !j.id?.startsWith('mock_')) as unknown as T;
      }
      if (key === 'announcements' && Array.isArray(parsed)) {
        return parsed.filter((a: any) => a && a.id !== 'anc_001' && a.id !== 'anc_002' && !a.id?.startsWith('mock_')) as unknown as T;
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function setLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`pca_${key}`, JSON.stringify(value));
  } catch {
    // ignore
  }
}

// Global in-memory subscribers
export interface FirestoreSyncScope {
  uid: string;
  role: 'student' | 'teacher';
  courseIds: string[];
}

interface ScopedListener<T> {
  scope: FirestoreSyncScope;
  callback: (data: T[]) => void;
}

const subscribers = {
  tasks: new Set<ScopedListener<LiveTask>>(),
  submissions: new Set<ScopedListener<StudentTaskSubmission>>(),
  justifications: new Set<ScopedListener<AbsenceJustification>>(),
  announcements: new Set<ScopedListener<TeacherAnnouncement>>(),
};

function filterForScope<T>(
  type: keyof typeof subscribers,
  rows: T[],
  scope: FirestoreSyncScope,
): T[] {
  const courseIds = new Set(scope.courseIds);
  return rows.filter(row => {
    const record = row as {
      courseId?: unknown;
      studentId?: unknown;
      teacherId?: unknown;
    };
    if (type === 'submissions' || type === 'justifications') {
      return scope.role === 'student'
        ? record.studentId === scope.uid
        : typeof record.courseId === 'string' && courseIds.has(record.courseId);
    }
    if (typeof record.courseId !== 'string' || !courseIds.has(record.courseId)) return false;
    return type !== 'tasks' || scope.role === 'student' || record.teacherId === scope.uid;
  });
}

function deliver<T>(
  type: keyof typeof subscribers,
  payload: T[],
  listeners: Set<ScopedListener<T>>,
): void {
  listeners.forEach(listener => listener.callback(filterForScope(type, payload, listener.scope)));
}

function notifyChannel(type: string, payload: unknown) {
  if (channel) {
    try {
      const uid = auth.currentUser?.uid;
      if (uid) channel.postMessage({ type, payload, uid, timestamp: Date.now() });
    } catch {
      // ignore
    }
  }
}

// Listen to cross-tab messages
if (channel) {
  channel.onmessage = (event) => {
    const { type, payload, uid } = event.data || {};
    if (!uid || uid !== auth.currentUser?.uid || !Array.isArray(payload)) return;
    if (type === 'tasks' && Array.isArray(payload)) {
      setLocal('tasks', payload);
      deliver('tasks', payload, subscribers.tasks);
    } else if (type === 'submissions' && Array.isArray(payload)) {
      setLocal('submissions', payload);
      deliver('submissions', payload, subscribers.submissions);
    } else if (type === 'justifications' && Array.isArray(payload)) {
      setLocal('justifications', payload);
      deliver('justifications', payload, subscribers.justifications);
    } else if (type === 'announcements' && Array.isArray(payload)) {
      setLocal('announcements', payload);
      deliver('announcements', payload, subscribers.announcements);
    }
  };
}

function subscribeScopedCollection<T>(
  collectionName: string,
  key: keyof typeof subscribers,
  scope: FirestoreSyncScope,
  callback: (rows: T[]) => void,
): () => void {
  if (!auth.currentUser || auth.currentUser.uid !== scope.uid) {
    callback([]);
    return () => {};
  }
  const courses = [...new Set(scope.courseIds.filter(courseId =>
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(courseId),
  ))];
  const rowsByQuery = new Map<string, T[]>();
  const unsubscribers: (() => void)[] = [];
  const publish = () => {
    const rows = [...rowsByQuery.values()].flat();
    setLocal(key, rows);
    callback(filterForScope(key, rows, scope));
  };
  const targets = (scope.role === 'student' && (key === 'submissions' || key === 'justifications'))
    ? [{ id: `student:${scope.uid}`, field: 'studentId', value: scope.uid }]
    : courses.map(courseId => ({ id: `course:${courseId}`, field: 'courseId', value: courseId }));

  for (const target of targets) {
    const scopedQuery = query(
      collection(db, collectionName),
      where(target.field, '==', target.value),
    );
    unsubscribers.push(onSnapshot(scopedQuery, { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.hasPendingWrites) return;
      rowsByQuery.set(target.id, snapshot.docs.map(item => ({
        ...item.data(),
        id: item.id,
      }) as T));
      publish();
    }, error => {
      console.warn(`Firestore ${collectionName} snapshot warning:`, error.message);
    }));
  }
  if (!targets.length) publish();
  return () => unsubscribers.forEach(unsubscribe => unsubscribe());
}

// ==========================================
// 1. TASKS SYNC
// ==========================================
export function subscribeToTasks(
  callback: (tasks: LiveTask[]) => void,
  scope: FirestoreSyncScope,
): () => void {
  const listener = { scope, callback };
  subscribers.tasks.add(listener);
  callback(filterForScope('tasks', getLocal<LiveTask[]>('tasks', INITIAL_TASKS), scope));
  const unsubscribe = subscribeScopedCollection<LiveTask>('tasks', 'tasks', scope, rows => {
    deliver('tasks', rows, subscribers.tasks);
  });
  return () => {
    subscribers.tasks.delete(listener);
    unsubscribe();
  };
}

export async function createLiveTask(taskData: Omit<LiveTask, 'id' | 'createdAt'>): Promise<LiveTask> {
  const newTask: LiveTask = {
    ...taskData,
    id: `task_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    createdAt: 'Recién asignada'
  };

  await setDoc(doc(db, 'tasks', newTask.id), {
    ...newTask,
    createdAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp()
  });
  const updated = [newTask, ...getLocal<LiveTask[]>('tasks', INITIAL_TASKS)];
  setLocal('tasks', updated);
  deliver('tasks', updated, subscribers.tasks);
  notifyChannel('tasks', updated);

  return newTask;
}

// ==========================================
// 2. SUBMISSIONS SYNC
// ==========================================
export function subscribeToSubmissions(
  callback: (subs: StudentTaskSubmission[]) => void,
  scope: FirestoreSyncScope,
): () => void {
  const listener = { scope, callback };
  subscribers.submissions.add(listener);
  callback(filterForScope(
    'submissions',
    getLocal<StudentTaskSubmission[]>('submissions', INITIAL_STUDENT_SUBMISSIONS),
    scope,
  ));
  const unsubscribe = subscribeScopedCollection<StudentTaskSubmission>(
    'submissions',
    'submissions',
    scope,
    rows => deliver('submissions', rows, subscribers.submissions),
  );
  return () => {
    subscribers.submissions.delete(listener);
    unsubscribe();
  };
}

export async function submitStudentTask(data: {
  studentId: string;
  studentName: string;
  studentAvatar?: string;
  courseId: string;
  courseTitle: string;
  topicId: string;
  topicTitle: string;
  submissionText: string;
  submissionId?: string;
  attachmentName?: string;
  attachmentPath?: string;
}): Promise<StudentTaskSubmission> {
  const { submissionId, ...submissionData } = data;
  const newSubmission: StudentTaskSubmission = {
    ...submissionData,
    id: submissionId || `sub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    submittedAt: 'Hoy, hace un momento',
    status: 'pending'
  };

  await setDoc(doc(db, 'submissions', newSubmission.id), {
    ...newSubmission,
    createdAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp()
  }, { merge: true });

  const subs = getLocal<StudentTaskSubmission[]>('submissions', INITIAL_STUDENT_SUBMISSIONS);
  const updated = [newSubmission, ...subs.filter(sub => sub.id !== newSubmission.id)];
  setLocal('submissions', updated);
  deliver('submissions', updated, subscribers.submissions);
  notifyChannel('submissions', updated);

  return newSubmission;
}

export async function gradeStudentSubmission(submissionId: string, grade: number, feedback: string): Promise<void> {
  if (!Number.isFinite(grade) || grade < 0 || grade > 100) {
    throw new Error('La calificación debe estar entre 0 y 100.');
  }
  const nowStr = 'Hoy a las ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const status = grade < 70 ? 'needs_revision' : 'graded';
  await updateDoc(doc(db, 'submissions', submissionId), {
    grade,
    teacherFeedback: feedback,
    gradedAt: nowStr,
    status,
    updatedAt: serverTimestamp()
  });

  const subs = getLocal<StudentTaskSubmission[]>('submissions', INITIAL_STUDENT_SUBMISSIONS);
  const updated = subs.map((s): StudentTaskSubmission => {
    if (s.id === submissionId) {
      return {
        ...s,
        grade,
        teacherFeedback: feedback,
        gradedAt: nowStr,
        status
      };
    }
    return s;
  });

  setLocal('submissions', updated);
  deliver('submissions', updated, subscribers.submissions);
  notifyChannel('submissions', updated);
}

// ==========================================
// 3. ABSENCE JUSTIFICATIONS SYNC
// ==========================================
export function subscribeToJustifications(
  callback: (justs: AbsenceJustification[]) => void,
  scope: FirestoreSyncScope,
): () => void {
  const listener = { scope, callback };
  subscribers.justifications.add(listener);
  callback(filterForScope(
    'justifications',
    getLocal<AbsenceJustification[]>('justifications', INITIAL_ABSENCE_JUSTIFICATIONS),
    scope,
  ));
  const unsubscribe = subscribeScopedCollection<AbsenceJustification>(
    'justifications',
    'justifications',
    scope,
    rows => deliver('justifications', rows, subscribers.justifications),
  );
  return () => {
    subscribers.justifications.delete(listener);
    unsubscribe();
  };
}

export async function submitStudentJustification(data: {
  studentId: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  classDate: string;
  reason: string;
  documentProofName?: string;
}): Promise<AbsenceJustification> {
  const newJust: AbsenceJustification = {
    ...data,
    id: `just_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    status: 'pending',
    submittedAt: 'Hoy, hace un momento'
  };

  await setDoc(doc(db, 'justifications', newJust.id), {
    ...newJust,
    createdAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp()
  });
  const updated = [newJust, ...getLocal<AbsenceJustification[]>('justifications', INITIAL_ABSENCE_JUSTIFICATIONS)];
  setLocal('justifications', updated);
  deliver('justifications', updated, subscribers.justifications);
  notifyChannel('justifications', updated);

  return newJust;
}

export async function reviewStudentJustification(
  justificationId: string, 
  status: 'approved' | 'rejected', 
  teacherNotes: string
): Promise<void> {
  const justs = getLocal<AbsenceJustification[]>('justifications', INITIAL_ABSENCE_JUSTIFICATIONS);
  const updated = justs.map(j => {
    if (j.id === justificationId) {
      return {
        ...j,
        status,
        teacherNotes: teacherNotes || (status === 'approved' ? 'Justificante aceptado por el docente.' : 'Justificante rechazado por falta de sustento.')
      };
    }
    return j;
  });

  await updateDoc(doc(db, 'justifications', justificationId), {
    status,
    teacherNotes,
    reviewedAt: new Date().toISOString(),
    updatedAt: serverTimestamp()
  });
  setLocal('justifications', updated);
  deliver('justifications', updated, subscribers.justifications);
  notifyChannel('justifications', updated);
}

// ==========================================
// 4. ANNOUNCEMENTS SYNC
// ==========================================
export function subscribeToAnnouncements(
  callback: (anns: TeacherAnnouncement[]) => void,
  scope: FirestoreSyncScope,
): () => void {
  const listener = { scope, callback };
  subscribers.announcements.add(listener);
  callback(filterForScope(
    'announcements',
    getLocal<TeacherAnnouncement[]>('announcements', INITIAL_TEACHER_ANNOUNCEMENTS),
    scope,
  ));
  const unsubscribe = subscribeScopedCollection<TeacherAnnouncement>(
    'announcements',
    'announcements',
    scope,
    rows => deliver('announcements', rows, subscribers.announcements),
  );
  return () => {
    subscribers.announcements.delete(listener);
    unsubscribe();
  };
}

export async function createTeacherAnnouncement(data: {
  courseId: string;
  courseTitle: string;
  title: string;
  content: string;
  priority: 'normal' | 'urgent';
}): Promise<TeacherAnnouncement> {
  const newAnn: TeacherAnnouncement = {
    ...data,
    id: `anc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    createdAt: 'Hoy a las ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    viewsCount: 1
  };

  await setDoc(doc(db, 'announcements', newAnn.id), {
    ...newAnn,
    createdAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp()
  });
  const updated = [newAnn, ...getLocal<TeacherAnnouncement[]>('announcements', INITIAL_TEACHER_ANNOUNCEMENTS)];
  setLocal('announcements', updated);
  deliver('announcements', updated, subscribers.announcements);
  notifyChannel('announcements', updated);

  return newAnn;
}

// ==========================================
// 5. LIVE VIRTUAL CLASSROOM SYNC
// ==========================================
export function getActiveTeacherClassrooms(courseIds: string[]) {
  return findActiveTeacherClassrooms(courseIds, async courseId => {
    const snapshot = await getDocFromServer(doc(db, 'classroom_sessions', `live_${courseId}`));
    return snapshot.exists() ? snapshot.data() : null;
  });
}

export function subscribeToClassroomSession(
  callback: (session: LiveClassroomSession) => void,
  courseId?: string,
  options?: { emitInitial?: boolean },
): () => void {
  const initialSession = courseId
    ? { ...INITIAL_CLASSROOM_SESSION, courseId, courseTitle: '' }
    : INITIAL_CLASSROOM_SESSION;
  if (options?.emitInitial !== false) callback(initialSession);

  let unsubscribeFirestore = () => {};
  try {
    const sessionId = courseId ? `live_${courseId}` : 'live_session_current';
    console.log(`🔗 Subscribing to Firestore: classroom_sessions/${sessionId}`);
    const sessionDocRef = doc(db, 'classroom_sessions', sessionId);
    unsubscribeFirestore = onSnapshot(sessionDocRef, { includeMetadataChanges: true }, (docSnap) => {
      if (docSnap.metadata.hasPendingWrites || docSnap.metadata.fromCache) return;
      console.log(`📡 Firestore update received for ${sessionId}:`, docSnap.data());
      if (docSnap.exists()) {
        const liveData = { id: docSnap.id, ...docSnap.data() } as LiveClassroomSession;
        callback(liveData);
      } else {
        callback(initialSession);
      }
    }, (err) => {
      console.warn('Firestore classroom snapshot warning:', err.message);
    });
  } catch (e) {
    console.warn('Firestore classroom init warning:', e);
  }

  return () => {
    unsubscribeFirestore();
  };
}

export async function updateClassroomSession(
  updates: Partial<LiveClassroomSession>,
  courseId: string
): Promise<void> {
  if (!courseId || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(courseId)) {
    throw new Error('Selecciona un curso válido para actualizar la clase.');
  }
  const sessionId = `live_${courseId}`;
  await setDoc(doc(db, 'classroom_sessions', sessionId), {
    ...updates,
    updatedAt: serverTimestamp()
  }, { merge: true });
}

export async function sendClassroomChatMessage(data: {
  sender: string;
  role: 'teacher' | 'student';
  text: string;
  courseId?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sesión para enviar mensajes.');
  if (!data.courseId || !data.sender.trim() || data.sender.length > 100 ||
      !data.text.trim() || data.text.length > 2000) {
    throw new Error('El mensaje o la información del aula no son válidos.');
  }
  const newMsg: ClassroomChatMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    sender: data.sender,
    senderUid: user.uid,
    role: data.role,
    text: data.text,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };

  const sessionId = data.courseId ? `live_${data.courseId}` : 'live_session_current';
  await updateDoc(doc(db, 'classroom_sessions', sessionId), {
    chatMessages: arrayUnion(newMsg),
    updatedAt: serverTimestamp(),
  });
}
