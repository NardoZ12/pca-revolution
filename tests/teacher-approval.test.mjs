import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { handleTeacherApprovalRequest } from '../server/teacherApproval.ts';

function environment() {
  return {
    NODE_ENV: 'test',
    FIREBASE_ADMIN_PROJECT_ID: 'demo-pca-security',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8189',
  };
}

test('solo un administrador verificado puede aprobar o rechazar perfiles docentes', async () => {
  const auth = {
    verifyIdToken: async token => token === 'admin'
      ? { uid: 'admin-1', email_verified: true, access_admin: true }
      : { uid: 'ordinary', email_verified: true, access_admin: false },
  };
  let updated = null;
  const firestore = {
    doc: path => ({
      get: async () => ({
        exists: true,
        get: key => key === 'email' ? 'teacher@example.test' : undefined,
      }),
      path,
    }),
    runTransaction: async callback => callback({
      update: (ref, data) => { updated = { path: ref.path, data }; },
    }),
  };
  const oldEnv = { ...process.env };
  Object.assign(process.env, environment());
  try {
    const denied = await handleTeacherApprovalRequest(
      { authorization: 'Bearer ordinary', body: { email: 'teacher@example.test', approved: true } },
      { auth, firestore },
    );
    assert.equal(denied.status, 403);
  } finally {
    Object.assign(process.env, oldEnv);
  }

  Object.assign(process.env, environment());
  try {
    const result = await handleTeacherApprovalRequest(
      { authorization: 'Bearer admin', body: { email: 'teacher@example.test', approved: true } },
      { auth, firestore },
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.status, 'approved');
    assert.equal(updated.path, 'teachers/teacher_example_test');
    assert.equal(updated.data.isVerified, true);
  } finally {
    Object.assign(process.env, oldEnv);
  }
});
