import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { TokenVerifier } from 'livekit-server-sdk';
import { Timestamp } from 'firebase-admin/firestore';
import { getLiveKitTokenResponse, LiveKitAccessError } from '../server/livekitAccess.ts';

const apiKey = 'test-key';
const apiSecret = 'test-secret-with-at-least-32-characters';

function fixture(uid = 'student-a') {
  const docs = new Map([
    ['courses/course-a', { ownerUid: 'teacher-a', status: 'published' }],
    ['teacher_courses/course-a', { ownerUid: 'teacher-a' }],
    ['students/student-a/course_access/course-a', { active: true }],
    ['students/student-a', { uid: 'student-a', displayName: 'Estudiante real' }],
  ]);
  const dependencies = {
    apiKey,
    apiSecret,
    livekitUrl: 'wss://example.test',
    verifyToken: async token => {
      if (token !== 'valid') throw Object.assign(new Error('Invalid'), { code: 'auth/invalid-id-token' });
      return { uid, email_verified: true };
    },
    readDocument: async path => docs.get(path) || null,
  };
  return { dependencies, docs };
}

async function request(dependencies, body, authorization = 'Bearer valid') {
  return getLiveKitTokenResponse(authorization, body, () => dependencies);
}

test('requiere identidad válida y rechaza datos de curso incorrectos', async () => {
  const { dependencies } = fixture();
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'student' }, '')).status, 401);
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'student' }, 'Bearer invalid')).status, 401);
  for (const code of ['auth/id-token-expired', 'auth/id-token-revoked', 'auth/user-disabled']) {
    dependencies.verifyToken = async () => { throw Object.assign(new Error('Invalid'), { code }); };
    assert.equal((await request(dependencies, { courseId: 'course-a', role: 'student' })).status, 401);
  }
  dependencies.verifyToken = async () => ({ uid: 'student-a' });
  assert.equal((await request(dependencies, { courseId: '../course-a', role: 'student' })).status, 400);
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'admin' })).status, 400);
});

test('el estudiante solo recibe token para su curso y no puede hacerse pasar por profesor', async () => {
  const { dependencies, docs } = fixture();
  const result = await request(dependencies, {
    courseId: 'course-a', role: 'student',
    roomName: 'otra-sala', participantIdentity: 'teacher-a', participantName: 'Profesor falso',
  });
  assert.equal(result.status, 200);
  const claims = await new TokenVerifier(apiKey, apiSecret).verify(result.body.token);
  assert.equal(claims.sub, 'student-student-a');
  assert.equal(claims.name, 'Estudiante real');
  assert.equal(claims.video.room, 'pca-course-course-a');
  assert.deepEqual(claims.video.canPublishSources, ['camera', 'microphone']);
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'teacher' })).status, 403);
  docs.delete('students/student-a/course_access/course-a');
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'student' })).status, 403);
  docs.set('students/student-a/course_access/course-a', { active: false });
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'student' })).status, 403);
  docs.set('students/student-a/course_access/course-a', { active: true });
  docs.set('courses/course-a', { ownerUid: 'teacher-a', status: 'draft' });
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'student' })).status, 403);
});

test('solo el propietario validado puede dirigir el aula', async () => {
  const { dependencies, docs } = fixture('teacher-a');
  const result = await request(dependencies, { courseId: 'course-a', role: 'teacher' });
  assert.equal(result.status, 200);
  const claims = await new TokenVerifier(apiKey, apiSecret).verify(result.body.token);
  assert.equal(claims.sub, 'teacher-teacher-a');
  assert.equal(claims.video.room, 'pca-course-course-a');
  assert.deepEqual(claims.video.canPublishSources, ['camera', 'microphone', 'screen_share']);
  docs.set('course_owner_assignments/course-a', { ownerUid: 'teacher-b' });
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'teacher' })).status, 403);
  docs.set('course_owner_assignments/course-a', { ownerUid: 'teacher-a' });
  dependencies.verifyToken = async () => ({ uid: 'teacher-a', email_verified: false });
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'teacher' })).status, 403);
  dependencies.verifyToken = async () => ({ uid: 'teacher-a', email_verified: true });
  docs.set('courses/course-a', { ownerUid: 'teacher-b', status: 'published' });
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'teacher' })).status, 403);
  docs.delete('teacher_courses/course-a');
  docs.set('courses/course-a', { status: 'published' });
  assert.equal((await request(dependencies, { courseId: 'course-a', role: 'teacher' })).status, 200);
});

test('el acceso temporal al aula termina al vencerse y rechaza fechas inválidas', async () => {
  const { dependencies, docs } = fixture();
  const path = 'students/student-a/course_access/course-a';
  const body = { courseId: 'course-a', role: 'student' };
  const expiresAt = Timestamp.fromMillis(Date.now() + 60000);
  docs.set(path, { active: true, expiresAt });
  const result = await request(dependencies, body);
  assert.equal(result.status, 200);
  const claims = await new TokenVerifier(apiKey, apiSecret).verify(result.body.token);
  assert.ok(claims.exp <= Math.floor(expiresAt.toMillis() / 1000));
  for (const expiresAt of [Timestamp.fromMillis(Date.now() - 1000), null, 'invalid']) {
    docs.set(path, { active: true, expiresAt });
    assert.equal((await request(dependencies, body)).status, 403);
  }
});

test('bloquea accesos antiguos hasta el canje y conserva accesos PayPal', async () => {
  const { dependencies, docs } = fixture();
  const path = 'students/student-a/course_access/course-a';
  const body = { courseId: 'course-a', role: 'student' };

  docs.set(path, { active: true, requiresManualCode: true, manualCodeRedeemed: false });
  assert.equal((await request(dependencies, body)).status, 403);

  docs.set(path, { active: true, requiresManualCode: true, manualCodeRedeemed: true });
  assert.equal((await request(dependencies, body)).status, 200);

  docs.set(path, { active: true, source: 'sandbox_paypal' });
  assert.equal((await request(dependencies, body)).status, 200);
});

test('errores de verificación y configuración cierran el acceso sin emitir tokens', async () => {
  const { dependencies } = fixture();
  dependencies.readDocument = async () => { throw new Error('Failure'); };
  const result = await request(dependencies, { courseId: 'course-a', role: 'student' });
  assert.equal(result.status, 503);
  assert.equal('token' in result.body, false);
  const disabled = await getLiveKitTokenResponse('Bearer valid', { courseId: 'course-a', role: 'student' }, () => {
    throw new LiveKitAccessError(503, 'No habilitado');
  });
  assert.equal(disabled.status, 503);
});
