import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { changeTestCourseAccess } from '../server/courseAccessAdmin.ts';
import { recordVerifiedSandboxCoursePayment } from '../server/sandboxPaymentLedger.ts';
import { getLiveKitTokenResponse } from '../server/livekitAccess.ts';

const projectId = 'demo-pca-course-security';
for (const name of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env[name] || '')) {
    throw new Error(`${name} debe apuntar a un emulador local.`);
  }
}
const app = initializeApp({ projectId }, 'course-access-admin-test');
const auth = getAuth(app);
const db = getFirestore(app);
let environment;
let adminToken;
let ordinaryToken;
let unverifiedAdminToken;
let studentToken;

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

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
  });
  for (const [uid, verified] of [
    ['admin-a', true], ['ordinary-a', true], ['admin-unverified', false],
    ['student-a', true], ['student-unverified', false],
  ]) {
    await auth.createUser({
      uid, email: `${uid}@example.test`, emailVerified: verified, password: 'password-for-test',
    });
  }
  await auth.setCustomUserClaims('admin-a', { access_admin: true });
  await auth.setCustomUserClaims('admin-unverified', { access_admin: true });
  [adminToken, ordinaryToken, unverifiedAdminToken, studentToken] = await Promise.all([
    signIn('admin-a@example.test'), signIn('ordinary-a@example.test'),
    signIn('admin-unverified@example.test'), signIn('student-a@example.test'),
  ]);
  await Promise.all([
    db.doc('courses/course-a').set({ status: 'published' }),
    db.doc('courses/course-draft').set({ status: 'draft' }),
  ]);
});

after(async () => {
  await environment?.cleanup();
  await deleteApp(app);
});

test('solo un administrador verificado gestiona matrículas de prueba con auditoría atómica', async () => {
  const change = {
    adminIdToken: adminToken, studentUid: 'student-a', courseId: 'course-a',
    active: true, reason: 'Prueba autorizada',
  };
  await assert.rejects(changeTestCourseAccess(auth, { ...change, adminIdToken: ordinaryToken }), /permiso/);
  await assert.rejects(changeTestCourseAccess(auth, { ...change, adminIdToken: unverifiedAdminToken }), /permiso/);
  await assert.rejects(changeTestCourseAccess(auth, { ...change, adminIdToken: 'invalid' }));
  await assert.rejects(changeTestCourseAccess(auth, { ...change, studentUid: '../otro' }), /válidos/);
  await assert.rejects(changeTestCourseAccess(auth, { ...change, reason: ' ' }), /válidos/);
  await assert.rejects(changeTestCourseAccess(auth, { ...change, studentUid: 'student-unverified' }), /verificado/);
  await assert.rejects(changeTestCourseAccess(auth, { ...change, studentUid: 'no-existe' }));
  await assert.rejects(changeTestCourseAccess(auth, { ...change, courseId: 'course-draft' }), /publicado/);
  await auth.updateUser('student-a', { disabled: true });
  await assert.rejects(changeTestCourseAccess(auth, change), /cuenta activa/);
  await auth.updateUser('student-a', { disabled: false });
  assert.equal((await db.collection('course_access_audit').get()).size, 0);

  const host = process.env.FIRESTORE_EMULATOR_HOST;
  delete process.env.FIRESTORE_EMULATOR_HOST;
  try {
    await assert.rejects(changeTestCourseAccess(auth, change), /emuladores locales/);
  } finally {
    process.env.FIRESTORE_EMULATOR_HOST = host;
  }

  const outcomes = await Promise.all([
    changeTestCourseAccess(auth, change), changeTestCourseAccess(auth, change),
  ]);
  assert.deepEqual(outcomes.sort(), ['changed', 'unchanged']);
  const accessRef = db.doc('students/student-a/course_access/course-a');
  assert.equal((await accessRef.get()).get('active'), true);
  let audit = await db.collection('course_access_audit').get();
  assert.equal(audit.size, 1);
  assert.equal(audit.docs[0].get('actorUid'), 'admin-a');

  const student = environment.authenticatedContext('student-a').firestore();
  await assertSucceeds(getDocs(collection(student, 'students', 'student-a', 'course_access')));
  await assertFails(setDoc(doc(student, 'students', 'student-a', 'course_access', 'course-a'), { active: true }));
  await assertFails(getDocs(collection(student, 'course_access_audit')));
  const dependencies = {
    apiKey: 'test-key',
    apiSecret: 'test-secret-with-at-least-32-characters',
    livekitUrl: 'wss://example.test',
    verifyToken: token => auth.verifyIdToken(token, true),
    readDocument: async path => {
      const snapshot = await db.doc(path).get();
      return snapshot.exists ? snapshot.data() : null;
    },
  };
  const tokenRequest = () => getLiveKitTokenResponse(`Bearer ${studentToken}`,
    { courseId: 'course-a', role: 'student' }, () => dependencies);
  assert.equal((await tokenRequest()).status, 200);
  await db.doc('courses/course-a').update({ status: 'draft' });
  assert.equal(await changeTestCourseAccess(auth, { ...change, active: false }), 'changed');
  assert.equal(await changeTestCourseAccess(auth, { ...change, active: false }), 'unchanged');
  assert.equal((await accessRef.get()).get('active'), false);
  await db.doc('courses/course-a').update({ status: 'published' });
  assert.equal((await tokenRequest()).status, 403);
  audit = await db.collection('course_access_audit').get();
  assert.equal(audit.size, 2);

  await auth.updateUser('admin-a', { disabled: true });
  await assert.rejects(changeTestCourseAccess(auth, { ...change, active: false }));
});

test('registra el pago verificado y la matrícula una sola vez en el emulador', async () => {
  const previousEnv = process.env.PAYPAL_ENV;
  process.env.PAYPAL_ENV = 'sandbox';
  const paidThroughMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payment = {
    eventId: 'WH-TEST1', saleId: 'SALE-TEST1', subscriptionId: 'I-TEST1',
    studentUid: 'student-a', courseId: 'ingles-bilingue-caribe', planId: 'P-TEST1',
    amountCents: 3498, currency: 'USD', paidThroughMs,
  };
  const accessRef = db.doc(`students/student-a/course_access/${payment.courseId}`);
  const bindingRef = db.doc(`sandbox_payment_subscriptions/${payment.subscriptionId}`);
  try {
    await db.doc(`courses/${payment.courseId}`).set({ status: 'published' });
    await bindingRef.set({
      studentUid: payment.studentUid, courseId: payment.courseId, planId: payment.planId,
    });
    await assert.rejects(recordVerifiedSandboxCoursePayment(auth, { ...payment, amountCents: 1 }), /importe/);
    await assert.rejects(recordVerifiedSandboxCoursePayment(auth, { ...payment, planId: 'P-OTHER' }), /suscripción/);
    assert.equal((await accessRef.get()).exists, false);

    const results = await Promise.all([
      recordVerifiedSandboxCoursePayment(auth, payment),
      recordVerifiedSandboxCoursePayment(auth, payment),
    ]);
    assert.deepEqual(results.sort(), ['duplicate', 'recorded']);
    const access = await accessRef.get();
    assert.equal(access.get('active'), true);
    assert.equal(access.get('expiresAt').toMillis(), paidThroughMs);
    assert.equal((await db.collection('sandbox_payment_sales').get()).size, 1);
    assert.equal((await db.collection('sandbox_payment_events').get()).size, 1);
    assert.equal(await recordVerifiedSandboxCoursePayment(auth, { ...payment, eventId: 'WH-TEST2' }), 'duplicate');
    assert.equal((await db.collection('sandbox_payment_events').get()).size, 2);
    await assert.rejects(
      recordVerifiedSandboxCoursePayment(auth, { ...payment, eventId: 'WH-TEST3', paidThroughMs: paidThroughMs + 1000 }),
      /otros datos/,
    );
    assert.equal((await accessRef.get()).get('expiresAt').toMillis(), paidThroughMs);
    const renewedThrough = paidThroughMs + 30 * 24 * 60 * 60 * 1000;
    assert.equal(await recordVerifiedSandboxCoursePayment(auth, {
      ...payment, eventId: 'WH-RENEW', saleId: 'SALE-RENEW', paidThroughMs: renewedThrough,
    }), 'recorded');
    assert.equal(await recordVerifiedSandboxCoursePayment(auth, {
      ...payment, eventId: 'WH-LATE', saleId: 'SALE-LATE', paidThroughMs: paidThroughMs - 1000,
    }), 'recorded');
    assert.equal((await accessRef.get()).get('expiresAt').toMillis(), renewedThrough);

    await db.doc('sandbox_payment_subscriptions/I-OTHER').set({
      studentUid: payment.studentUid, courseId: payment.courseId, planId: payment.planId,
    });
    await assert.rejects(recordVerifiedSandboxCoursePayment(auth, {
      ...payment, eventId: 'WH-OTHER', saleId: 'SALE-OTHER', subscriptionId: 'I-OTHER',
    }), /conciliación/);

    const client = environment.authenticatedContext(payment.studentUid).firestore();
    await assertFails(setDoc(doc(client, 'sandbox_payment_events', 'WH-FAKE'), { saleId: payment.saleId }));
    await assertFails(setDoc(doc(client, 'students', payment.studentUid, 'course_access', payment.courseId), {
      active: true,
    }));

    await accessRef.update({ active: false });
    await assert.rejects(recordVerifiedSandboxCoursePayment(auth, {
      ...payment, eventId: 'WH-NEW', saleId: 'SALE-NEW', paidThroughMs: paidThroughMs + 1000,
    }), /conciliación/);
    process.env.PAYPAL_ENV = 'live';
    await assert.rejects(recordVerifiedSandboxCoursePayment(auth, payment), /emuladores/);
  } finally {
    if (previousEnv === undefined) delete process.env.PAYPAL_ENV;
    else process.env.PAYPAL_ENV = previousEnv;
  }
});
