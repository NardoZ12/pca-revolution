import { strict as assert } from 'node:assert';
import { after, before, beforeEach, test } from 'node:test';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { connectAuthEmulator, signInAnonymously, signOut } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocFromServer, setDoc, terminate } from 'firebase/firestore';
import { auth, db } from '../src/lib/firebase.ts';
import {
  gradeStudentSubmission, submitStudentTask, subscribeToSubmissions,
  sendClassroomChatMessage, updateClassroomSession, subscribeToClassroomSession,
} from '../src/lib/syncService.ts';

const emulator = process.env.FIRESTORE_EMULATOR_HOST?.split(':');
if (!emulator || !['127.0.0.1', 'localhost'].includes(emulator[0]) || !Number.isInteger(Number(emulator[1]))) {
  throw new Error('Estas pruebas requieren un emulador Firestore local.');
}

const values = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  },
});

let environment: RulesTestEnvironment;
const projectId = db.app.options.projectId;
if (!projectId) throw new Error('Falta el identificador de proyecto para el emulador.');
connectFirestoreEmulator(db, emulator[0], Number(emulator[1]));
const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!authEmulator || !/^(127\.0\.0\.1|localhost):\d+$/.test(authEmulator)) {
  throw new Error('Estas pruebas requieren un emulador Auth local.');
}
connectAuthEmulator(auth, `http://${authEmulator}`, { disableWarnings: true });

before(async () => {
  await signInAnonymously(auth);
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulator[0],
      port: Number(emulator[1]),
      rules: `rules_version = '2';
        service cloud.firestore {
          match /databases/{database}/documents {
            match /submissions/{id} {
              allow read: if true;
              allow create: if request.resource.data.submissionText != 'rechazar';
              allow update: if request.resource.data.grade != 10;
            }
            match /classroom_sessions/{id} {
              allow read: if true;
              allow create, update: if request.resource.data.courseTitle != 'rechazar';
            }
          }
        }`,
    },
  });
});
beforeEach(async () => {
  values.clear();
  await environment.clearFirestore();
});
after(async () => {
  await signOut(auth);
  await terminate(db);
  await environment?.cleanup();
});

const submission = {
  id: 'submission-a',
  studentId: 'student-a',
  studentName: 'Estudiante',
  courseId: 'course-a',
  courseTitle: 'Curso',
  topicId: 'task-a',
  topicTitle: 'Tarea',
  submittedAt: 'Hoy',
  status: 'pending',
  submissionText: 'Respuesta',
};

test('la calificación se confirma antes de actualizar la copia local', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'submissions', submission.id), submission);
  });
  values.set('pca_submissions', JSON.stringify([submission]));

  await assert.rejects(gradeStudentSubmission(submission.id, 10, 'Rechazada'));
  assert.deepEqual(JSON.parse(values.get('pca_submissions')!), [submission]);
  await assert.rejects(gradeStudentSubmission(submission.id, 101, 'Fuera de rango'));

  await gradeStudentSubmission(submission.id, 0, 'Necesita revisión');
  const saved = await getDocFromServer(doc(db, 'submissions', submission.id));
  assert.equal(saved.data()?.grade, 0);
  assert.equal(saved.data()?.status, 'needs_revision');
  const local = JSON.parse(values.get('pca_submissions')!);
  assert.equal(local[0].grade, 0);
  assert.equal(local[0].status, 'needs_revision');
});

test('una entrega rechazada no aparece como enviada', async () => {
  const data = {
    studentId: 'student-a',
    studentName: 'Estudiante',
    courseId: 'course-a',
    courseTitle: 'Curso',
    topicId: 'task-a',
    topicTitle: 'Tarea',
    submissionText: 'rechazar',
  };
  await assert.rejects(submitStudentTask(data));
  assert.equal(values.has('pca_submissions'), false);

  const sent = await submitStudentTask({ ...data, submissionText: 'Respuesta' });
  const saved = await getDocFromServer(doc(db, 'submissions', sent.id));
  assert.equal(saved.data()?.submissionText, 'Respuesta');
  assert.equal(JSON.parse(values.get('pca_submissions')!)[0].id, sent.id);
});

test('la suscripción no muestra una calificación rechazada', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'submissions', submission.id), submission);
  });

  const grades: Array<number | undefined> = [];
  let resolveInitial: () => void = () => {};
  const initial = new Promise<void>(resolve => { resolveInitial = resolve; });
  const unsubscribe = subscribeToSubmissions(items => {
    const item = items.find(candidate => candidate.id === submission.id);
    if (item) {
      grades.push(item.grade);
      resolveInitial();
    }
  }, {
    uid: auth.currentUser!.uid,
    role: 'teacher',
    courseIds: ['course-a'],
  });
  try {
    await Promise.race([
      initial,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No llegó la entrega inicial.')), 5000)),
    ]);
    await assert.rejects(gradeStudentSubmission(submission.id, 10, 'Rechazada'));
    await gradeStudentSubmission(submission.id, 80, 'Correcta');
    assert.ok(!grades.includes(10));
    assert.ok(grades.includes(80));
  } finally {
    unsubscribe();
  }
});

test('mensajes simultáneos se conservan y no reactivan una clase finalizada', async () => {
  await setDoc(doc(db, 'classroom_sessions', 'live_course-a'), {
    courseId: 'course-a', courseTitle: 'Curso', isLive: true, chatMessages: [],
  });
  values.set('pca_classroom_course-a', JSON.stringify({
    courseId: 'course-a', courseTitle: 'Curso', isLive: true, chatMessages: [],
  }));
  await Promise.all([
    sendClassroomChatMessage({ courseId: 'course-a', sender: 'Alumno', role: 'student', text: 'Hola' }),
    sendClassroomChatMessage({ courseId: 'course-a', sender: 'Docente', role: 'teacher', text: 'Bienvenido' }),
  ]);
  await updateClassroomSession({ isLive: false }, 'course-a');
  await sendClassroomChatMessage({ courseId: 'course-a', sender: 'Alumno', role: 'student', text: 'Gracias' });
  const saved = await getDocFromServer(doc(db, 'classroom_sessions', 'live_course-a'));
  assert.equal(saved.data()?.isLive, false);
  assert.ok(saved.data()?.chatMessages.every((message: { senderUid: string }) => message.senderUid === auth.currentUser?.uid));
  assert.deepEqual(new Set(saved.data()?.chatMessages.map((message: { text: string }) => message.text)),
    new Set(['Hola', 'Bienvenido', 'Gracias']));
});

test('una actualización del aula rechazada no cambia la copia local', async () => {
  const initial = { courseId: 'course-a', courseTitle: 'Curso', isLive: false, chatMessages: [] };
  await setDoc(doc(db, 'classroom_sessions', 'live_course-a'), initial);
  values.set('pca_classroom_course-a', JSON.stringify(initial));
  await assert.rejects(updateClassroomSession({ isLive: true, courseTitle: 'rechazar' }, 'course-a'));
  assert.deepEqual(JSON.parse(values.get('pca_classroom_course-a')!), initial);
  const saved = await getDocFromServer(doc(db, 'classroom_sessions', 'live_course-a'));
  assert.equal(saved.data()?.isLive, false);
});

test('el aula ignora la copia local y no anuncia escrituras rechazadas', async () => {
  await setDoc(doc(db, 'classroom_sessions', 'live_course-a'), {
    courseId: 'course-a', courseTitle: 'Curso', isLive: false, chatMessages: [],
  });
  values.set('pca_classroom_course-a', JSON.stringify({
    courseId: 'course-a', isLive: true, courseTitle: 'Caché antiguo',
  }));
  const states: boolean[] = [];
  let resolveLive: () => void = () => {};
  const live = new Promise<void>(resolve => { resolveLive = resolve; });
  const stop = subscribeToClassroomSession(session => {
    states.push(session.isLive);
    if (session.isLive) resolveLive();
  }, 'course-a');
  try {
    assert.equal(states[0], false);
    await assert.rejects(updateClassroomSession({ isLive: true, courseTitle: 'rechazar' }, 'course-a'));
    assert.ok(!states.includes(true));
    await updateClassroomSession({ isLive: true }, 'course-a');
    await Promise.race([
      live,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No llegó la clase confirmada.')), 5000)),
    ]);
  } finally {
    stop();
  }
});
