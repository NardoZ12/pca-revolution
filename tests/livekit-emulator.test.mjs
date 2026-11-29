import { strict as assert } from 'node:assert';
import { after, before, test } from 'node:test';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { TokenVerifier } from 'livekit-server-sdk';
import handler from '../api/livekit/token.ts';

const projectId = 'demo-pca-course-security';
for (const name of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) {
  if (!/^((127\.0\.0\.1)|localhost):\d+$/.test(process.env[name] || '')) {
    throw new Error(`${name} debe apuntar a un emulador local.`);
  }
}
process.env.VERCEL_ENV = 'preview';
process.env.VITE_FIREBASE_CONFIG_JSON = JSON.stringify({
  projectId, apiKey: 'test-key', appId: 'test-app', authDomain: 'localhost',
});
process.env.FIREBASE_ADMIN_PROJECT_ID = projectId;
process.env.LIVEKIT_URL = 'wss://example.test';
process.env.LIVEKIT_API_KEY = 'test-key';
process.env.LIVEKIT_API_SECRET = 'test-secret-with-at-least-32-characters';
process.env.LIVEKIT_AUTHORIZATION_READY = 'true';
delete process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;

const app = initializeApp({ projectId }, 'livekit-emulator-test');
const auth = getAuth(app);
const db = getFirestore(app);
let studentToken;
let teacherToken;

async function signIn(email) {
  const response = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'password-for-test', returnSecureToken: true }),
    },
  );
  assert.equal(response.status, 200);
  return (await response.json()).idToken;
}

async function request(token, role, method = 'POST') {
  let status;
  let body;
  const response = {
    status(value) { status = value; return this; },
    json(value) { body = value; return this; },
  };
  await handler({
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: { courseId: 'course-a', role, participantIdentity: 'forged', roomName: 'forged' },
  }, response);
  return { status, body };
}

before(async () => {
  await auth.createUser({ uid: 'student-a', email: 'student@example.test', password: 'password-for-test' });
  await auth.createUser({ uid: 'teacher-a', email: 'teacher@example.test', password: 'password-for-test' });
  studentToken = await signIn('student@example.test');
  teacherToken = await signIn('teacher@example.test');
  await Promise.all([
    db.doc('courses/course-a').set({ ownerUid: 'teacher-a', status: 'published' }),
    db.doc('teacher_courses/course-a').set({ ownerUid: 'teacher-a' }),
    db.doc('students/student-a/course_access/course-a').set({ active: true }),
  ]);
});

after(async () => {
  await Promise.all(getApps().map(candidate => deleteApp(candidate)));
});

test('el endpoint verifica Firebase Auth, matrícula y propiedad en emuladores', async () => {
  assert.equal((await request(undefined, 'student')).status, 401);
  assert.equal((await request('invalid', 'student')).status, 401);
  assert.equal((await request(studentToken, 'student', 'GET')).status, 405);

  const student = await request(studentToken, 'student');
  assert.equal(student.status, 200);
  const claims = await new TokenVerifier(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET)
    .verify(student.body.token);
  assert.equal(claims.sub, 'student-student-a');
  assert.equal(claims.video.room, 'pca-course-course-a');
  assert.equal((await request(studentToken, 'teacher')).status, 403);
  assert.equal((await request(teacherToken, 'teacher')).status, 200);

  await db.doc('students/student-a/course_access/course-a').update({ active: false });
  assert.equal((await request(studentToken, 'student')).status, 403);
  await db.doc('students/student-a/course_access/course-a').update({ active: true });
  await auth.updateUser('student-a', { disabled: true });
  assert.equal((await request(studentToken, 'student')).status, 401);
});
