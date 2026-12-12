import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashStudentEnrollmentCode,
  redeemStudentEnrollmentCode,
} from '../server/studentEnrollment.ts';

const code = 'PCA-ABCD-EFGH-JKLM-NPQR-STUV-WXYZ';
const codeHash = hashStudentEnrollmentCode(code.slice(4).replace(/-/g, ''));

function dependencies(overrides = {}) {
  return {
    issuedCodeHashes: new Set([codeHash]),
    verifyIdToken: async token => ({
      uid: 'student-a',
      email: 'student@example.test',
      email_verified: token === 'verified',
    }),
    getUser: async () => ({
      email: 'student@example.test',
      emailVerified: true,
      disabled: false,
    }),
    redeem: async () => ({
      courseTitle: 'Curso de prueba',
      alreadyEnrolled: false,
    }),
    ...overrides,
  };
}

test('requiere sesión, formato válido y un código emitido', async () => {
  assert.equal((await redeemStudentEnrollmentCode({
    body: { code, courseId: 'course-a' },
  })).status, 401);

  assert.equal((await redeemStudentEnrollmentCode({
    authorization: 'Bearer verified',
    body: { code: 'PCA-NO-ES-VALIDO', courseId: 'course-a' },
  })).status, 400);

  const unknownCode = await redeemStudentEnrollmentCode({
    authorization: 'Bearer verified',
    body: { code: 'PCA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', courseId: 'course-a' },
  }, dependencies());
  assert.equal(unknownCode.status, 400);
});

test('no canjea códigos con correo sin verificar', async () => {
  let redeemCalled = false;
  const result = await redeemStudentEnrollmentCode({
    authorization: 'Bearer unverified',
    body: { code, courseId: 'course-a' },
  }, dependencies({
    redeem: async () => {
      redeemCalled = true;
      return { courseTitle: 'Curso de prueba', alreadyEnrolled: false };
    },
  }));
  assert.equal(result.status, 403);
  assert.equal(redeemCalled, false);
});

test('canjea un código válido y devuelve el curso concedido', async () => {
  let redeemed;
  const result = await redeemStudentEnrollmentCode({
    authorization: 'Bearer verified',
    body: { code: '  pca-abcd-efgh-jklm-npqr-stuv-wxyz  ', courseId: 'course-a' },
  }, dependencies({
    redeem: async (...args) => {
      redeemed = args;
      return { courseTitle: 'Curso de prueba', alreadyEnrolled: false };
    },
  }));

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {
    courseId: 'course-a',
    courseTitle: 'Curso de prueba',
    alreadyEnrolled: false,
  });
  assert.deepEqual(redeemed, ['student-a', 'student@example.test', 'course-a', codeHash]);
});
