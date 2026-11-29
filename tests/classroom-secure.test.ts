import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocFromServer, setDoc, terminate, Timestamp } from 'firebase/firestore';
import { auth, db } from '../src/lib/firebase.ts';
import {
  sendClassroomChatMessage, submitStudentJustification, submitStudentTask,
  subscribeToTasks, updateClassroomSession,
} from '../src/lib/syncService.ts';
import { subscribeToVerifiedCourseAccess } from '../src/lib/verifiedCourseAccess.ts';

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST?.split(':');
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!firestoreHost || !['127.0.0.1', 'localhost'].includes(firestoreHost[0]) ||
    !Number.isInteger(Number(firestoreHost[1])) ||
    !authHost || !/^(127\.0\.0\.1|localhost):\d+$/.test(authHost)) {
  throw new Error('Estas pruebas requieren emuladores locales de Auth y Firestore.');
}
const projectId = db.app.options.projectId;
if (!projectId) throw new Error('Falta el identificador de proyecto para el emulador.');
connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
connectFirestoreEmulator(db, firestoreHost[0], Number(firestoreHost[1]));
let environment: RulesTestEnvironment;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: firestoreHost[0],
      port: Number(firestoreHost[1]),
      rules: await readFile('firestore.rules', 'utf8'),
    },
  });
  await environment.clearFirestore();
});
after(async () => {
  await signOut(auth);
  await terminate(db);
  await environment?.cleanup();
});

test('el servicio real respeta las reglas de chat y la revocación de matrícula', async () => {
  const password = 'password-for-test';
  const teacher = await createUserWithEmailAndPassword(auth, 'teacher@example.test', password);
  const teacherUid = teacher.user.uid;
  await signOut(auth);
  const student = await createUserWithEmailAndPassword(auth, 'student@example.test', password);
  const studentUid = student.user.uid;
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, 'courses', 'course-a'), { status: 'published', ownerUid: teacherUid });
    await setDoc(doc(admin, 'teacher_courses', 'course-a'), { ownerUid: teacherUid });
    await setDoc(doc(admin, 'students', studentUid, 'course_access', 'course-a'), { active: true });
  });

  await signOut(auth);
  await signInWithEmailAndPassword(auth, 'teacher@example.test', password);
  await updateClassroomSession({
    courseId: 'course-a', courseTitle: 'Curso', topicTitle: 'Tema', teacherName: 'Docente',
    isLive: true, startedAt: '10:00', endedAt: null,
  }, 'course-a');
  await sendClassroomChatMessage({ courseId: 'course-a', sender: 'Docente', role: 'teacher', text: 'Bienvenidos' });
  await signOut(auth);
  await signInWithEmailAndPassword(auth, 'student@example.test', password);
  await sendClassroomChatMessage({ courseId: 'course-a', sender: 'Alumno', role: 'student', text: 'Presente' });
  const session = await getDocFromServer(doc(db, 'classroom_sessions', 'live_course-a'));
  assert.deepEqual(session.data()?.chatMessages.map((message: { senderUid: string }) => message.senderUid),
    [teacherUid, studentUid]);
  await assert.rejects(updateClassroomSession({ isLive: false }, 'course-a'));
  await assert.rejects(updateClassroomSession({ isLive: false }, ''), /curso válido/);
  await assert.rejects(sendClassroomChatMessage({
    courseId: 'course-a', sender: 'Alumno', role: 'teacher', text: 'Suplantación',
  }));
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', studentUid, 'course_access', 'course-a'), { active: false });
  });
  await assert.rejects(sendClassroomChatMessage({
    courseId: 'course-a', sender: 'Alumno', role: 'student', text: 'Sin acceso',
  }));
  await signOut(auth);
  await signInWithEmailAndPassword(auth, 'teacher@example.test', password);
  await updateClassroomSession({ isLive: false, endedAt: '11:00' }, 'course-a');
  const ended = await getDocFromServer(doc(db, 'classroom_sessions', 'live_course-a'));
  assert.equal(ended.data()?.isLive, false);
  assert.equal(ended.data()?.endedAt, '11:00');
  assert.equal(ended.data()?.chatMessages.length, 2);
  await signOut(auth);
  await assert.rejects(sendClassroomChatMessage({
    courseId: 'course-a', sender: 'Alumno', role: 'student', text: 'Sin sesión',
  }), /Inicia sesión/);
});

test('las matrículas verificadas se actualizan en tiempo real y rechazan datos inválidos', async () => {
  const account = await createUserWithEmailAndPassword(auth, 'access@example.test', 'password-for-test');
  const uid = account.user.uid;
  assert.throws(() => subscribeToVerifiedCourseAccess('other-user', () => {}, () => {}), /no coincide/);
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', uid, 'course_access', 'course-a'), { active: true });
    await setDoc(doc(context.firestore(), 'students', uid, 'course_access', 'course-b'), { active: false });
  });
  const values: string[][] = [];
  const errors: string[] = [];
  const stop = subscribeToVerifiedCourseAccess(uid, ids => values.push(ids), error => errors.push(error.message));
  const waitUntil = async (predicate: () => boolean) => {
    const deadline = Date.now() + 5000;
    while (!predicate()) {
      if (Date.now() > deadline) throw new Error('No llegó la actualización de matrícula.');
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  };
  try {
    await waitUntil(() => values.some(ids => ids.length === 1 && ids[0] === 'course-a'));
    await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'students', uid, 'course_access', 'course-a'), { active: false });
      await setDoc(doc(context.firestore(), 'students', uid, 'course_access', 'course-b'), { active: true });
    });
    await waitUntil(() => values.some(ids => ids.length === 1 && ids[0] === 'course-b'));
    await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'students', uid, 'course_access', 'course-b'), {
        active: true, expiresAt: Timestamp.fromMillis(Date.now() + 2000),
      });
    });
    await waitUntil(() => values.length > 0 && values[values.length - 1].length === 0);
    await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'students', uid, 'course_access', 'course-b'), { active: 'invalid' });
    });
    await waitUntil(() => errors.some(error => error.includes('inválidos')));
  } finally {
    stop();
  }
});

test('el servicio académico estudiantil cumple las reglas reales', async () => {
  await signOut(auth);
  const account = await createUserWithEmailAndPassword(
    auth,
    `academic-${Date.now()}@example.test`,
    'password-for-test',
  );
  const studentUid = account.user.uid;
  const courseId = 'academic-course-test';
  const taskId = 'academic-task-test';
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, 'courses', courseId), { status: 'published', ownerUid: 'teacher-a' });
    await setDoc(doc(admin, 'students', studentUid, 'course_access', courseId), { active: true });
    await setDoc(doc(admin, 'tasks', taskId), {
      id: taskId, courseId, title: 'Tarea de prueba', teacherId: 'teacher-a',
    });
  });

  let visibleTasks: string[] = [];
  const stop = subscribeToTasks(tasks => {
    visibleTasks = tasks.map(item => item.id);
  }, { uid: studentUid, role: 'student', courseIds: [courseId] });
  const deadline = Date.now() + 5000;
  try {
    while (!visibleTasks.includes(taskId)) {
      if (Date.now() >= deadline) throw new Error('El estudiante matriculado no recibió la tarea.');
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  } finally {
    stop();
  }

  const submission = await submitStudentTask({
    studentId: studentUid,
    studentName: 'Estudiante de prueba',
    courseId,
    courseTitle: 'Curso de prueba',
    topicId: taskId,
    topicTitle: 'Tarea de prueba',
    submissionText: 'Respuesta de prueba',
  });
  const savedSubmission = await getDocFromServer(doc(db, 'submissions', submission.id));
  assert.equal(savedSubmission.data()?.studentId, studentUid);
  assert.equal(savedSubmission.data()?.status, 'pending');

  const justification = await submitStudentJustification({
    studentId: studentUid,
    studentName: 'Estudiante de prueba',
    courseId,
    courseTitle: 'Curso de prueba',
    classDate: '2026-11-28',
    reason: 'Motivo de prueba',
  });

  const savedJustification = await getDocFromServer(doc(db, 'justifications', justification.id));
  assert.equal(savedJustification.data()?.status, 'pending');
  assert.equal(savedJustification.data()?.studentId, studentUid);
  assert.equal(savedSubmission.data()?.status, 'pending');

  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', studentUid, 'course_access', courseId), { active: false });
  });
  await assert.rejects(submitStudentTask({
    studentId: studentUid,
    studentName: 'Estudiante de prueba',
    courseId,
    courseTitle: 'Curso de prueba',
    topicId: taskId,
    topicTitle: 'Tarea de prueba',
    submissionText: 'Debe rechazarse',
  }));
});
