import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { deleteApp as deleteClientApp, initializeApp as initializeClientApp } from 'firebase/app';
import {
  applyActionCode, connectAuthEmulator, createUserWithEmailAndPassword, getAuth,
  signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import {
  connectFirestoreEmulator, doc, getFirestore as getClientFirestore, serverTimestamp, setDoc,
  terminate,
} from 'firebase/firestore';
import { deleteApp as deleteAdminApp, getApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { issuedStudentEnrollmentCodeHashes } from '../server/issuedStudentEnrollmentCodes.ts';
import { hashStudentEnrollmentCode, redeemStudentEnrollmentCode } from '../server/studentEnrollment.ts';

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const localHost = /^(127\.0\.0\.1|localhost):\d+$/;
if (!localHost.test(authHost || '') || !localHost.test(firestoreHost || '') || !projectId?.startsWith('demo-')) {
  throw new Error('Esta prueba requiere emuladores locales Auth y Firestore y un proyecto demo.');
}

function testCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const characters = Array.from(randomBytes(24), byte => alphabet[byte % alphabet.length]).join('');
  return `PCA-${characters.match(/.{4}/g).join('-')}`;
}

test('el registro y el canje respetan el curso inicial, el uso único y los accesos existentes', async () => {
  process.env.VITE_FIREBASE_CONFIG_JSON = JSON.stringify({
    projectId, apiKey: 'emulator-only', appId: 'emulator-only', authDomain: 'localhost',
  });
  const suffix = randomUUID();
  const codes = [testCode(), testCode()];
  const hashes = codes.map(code => hashStudentEnrollmentCode(code.slice(4).replace(/-/g, '')));
  if (new Set(hashes).size !== hashes.length || hashes.some(hash => issuedStudentEnrollmentCodeHashes.has(hash))) {
    throw new Error('Los códigos de prueba coinciden con otros códigos; vuelve a ejecutar la prueba.');
  }
  const clientApp = initializeClientApp({ projectId, apiKey: 'emulator-only' }, `enrollment-client-${suffix}`);
  const adminApp = initializeAdminApp({ projectId }, `enrollment-admin-${suffix}`);
  const auth = getAuth(clientApp);
  const clientDb = getClientFirestore(clientApp);
  const adminAuth = getAdminAuth(adminApp);
  const db = getAdminFirestore(adminApp);
  connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
  const [host, port] = firestoreHost.split(':');
  connectFirestoreEmulator(clientDb, host, Number(port));

  const courseA = `test-a-${suffix}`;
  const courseB = `test-b-${suffix}`;
  const email = `enrollment-${suffix}@example.test`;
  const password = 'Enrollment-test-2026!';
  let uid;

  try {
    hashes.forEach(hash => issuedStudentEnrollmentCodeHashes.add(hash));
    await Promise.all([
      db.doc(`courses/${courseA}`).set({ title: 'Curso inicial de prueba', status: 'published' }),
      db.doc(`courses/${courseB}`).set({ title: 'Segundo curso de prueba', status: 'published' }),
    ]);

    const user = (await createUserWithEmailAndPassword(auth, email, password)).user;
    uid = user.uid;
    await setDoc(doc(clientDb, 'students', uid), {
      uid, email, displayName: 'Estudiante de prueba', role: 'student', enrolledCourses: [],
      pendingCourseId: courseA, updatedAt: serverTimestamp(),
    });
    const redeem = async (code, courseId) => redeemStudentEnrollmentCode({
      authorization: `Bearer ${await auth.currentUser.getIdToken(true)}`,
      body: { code, courseId },
    });

    assert.equal((await redeem(codes[0], courseA)).status, 403);
    assert.equal((await db.doc(`student_enrollment_codes/${hashes[0]}`).get()).exists, false);

    const verificationLink = await adminAuth.generateEmailVerificationLink(email);
    const verificationCode = new URL(verificationLink).searchParams.get('oobCode');
    assert.ok(verificationCode);
    await applyActionCode(auth, verificationCode);
    await signOut(auth);
    await signInWithEmailAndPassword(auth, email, password);
    assert.equal((await redeem(codes[0], courseB)).status, 409);
    assert.equal((await db.doc(`student_enrollment_codes/${hashes[0]}`).get()).exists, false);

    assert.equal((await redeem(codes[0], courseA)).status, 200);
    const profile = await db.doc(`students/${uid}`).get();
    assert.equal(profile.get('pendingCourseId'), undefined);
    assert.deepEqual(profile.get('enrolledCourses'), [courseA]);
    assert.equal((await db.doc(`students/${uid}/course_access/${courseA}`).get()).get('active'), true);
    assert.equal((await redeem(codes[0], courseA)).status, 409);

    const alreadyEnrolled = await redeem(codes[1], courseA);
    assert.equal(alreadyEnrolled.status, 200);
    assert.equal(alreadyEnrolled.body.alreadyEnrolled, true);
    assert.equal((await db.doc(`student_enrollment_codes/${hashes[1]}`).get()).exists, false);

    // Simulate profiles created before the selected course was cleared.
    await db.doc(`students/${uid}`).update({ pendingCourseId: courseA });
    assert.equal((await redeem(codes[1], courseB)).status, 200);
    const updatedProfile = await db.doc(`students/${uid}`).get();
    assert.equal(updatedProfile.get('pendingCourseId'), undefined);
    assert.deepEqual(updatedProfile.get('enrolledCourses'), [courseA, courseB]);
    assert.equal((await db.doc(`student_enrollment_codes/${hashes[1]}`).get()).get('courseId'), courseB);
  } finally {
    hashes.forEach(hash => issuedStudentEnrollmentCodeHashes.delete(hash));
    if (uid) {
      await Promise.all([
        db.doc(`students/${uid}/course_access/${courseA}`).delete(),
        db.doc(`students/${uid}/course_access/${courseB}`).delete(),
        db.doc(`students/${uid}`).delete(),
        adminAuth.deleteUser(uid),
      ]);
    }
    await Promise.all([
      ...hashes.map(hash => db.doc(`student_enrollment_codes/${hash}`).delete()),
      db.doc(`courses/${courseA}`).delete(),
      db.doc(`courses/${courseB}`).delete(),
    ]);
    await terminate(clientDb);
    await deleteClientApp(clientApp);
    await deleteAdminApp(adminApp);
    const enrollmentApp = getApps().find(app => app.name === 'pca-student-enrollment');
    if (enrollmentApp) await deleteAdminApp(enrollmentApp);
  }
});
