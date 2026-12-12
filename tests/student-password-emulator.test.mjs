import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { changeStudentPassword } from '../src/lib/studentPassword.ts';

const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host || '') || !projectId?.startsWith('demo-')) {
  throw new Error('Esta prueba requiere un emulador Auth local y un proyecto demo.');
}

test('el cambio exige contraseña actual y la nueva contraseña funciona al iniciar sesión', async () => {
  const app = initializeApp({ projectId, apiKey: 'emulator-only' }, `password-${randomUUID()}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${host}`, { disableWarnings: true });
  const email = `password-${randomUUID()}@example.test`;
  const oldPassword = 'Old-password-2026!';
  const newPassword = 'New-password-2026!';
  let user;

  try {
    user = (await createUserWithEmailAndPassword(auth, email, oldPassword)).user;
    await assert.rejects(changeStudentPassword(user, 'other-user', oldPassword, newPassword), /sesión/);
    await assert.rejects(changeStudentPassword(user, user.uid, oldPassword, 'short'), /8 caracteres/);
    await assert.rejects(changeStudentPassword(user, user.uid, 'wrong-password', newPassword));
    await signOut(auth);
    user = (await signInWithEmailAndPassword(auth, email, oldPassword)).user;
    await changeStudentPassword(user, user.uid, oldPassword, newPassword);
    await signOut(auth);
    await assert.rejects(signInWithEmailAndPassword(auth, email, oldPassword));
    user = (await signInWithEmailAndPassword(auth, email, newPassword)).user;
  } finally {
    if (auth.currentUser) await deleteUser(auth.currentUser);
    await deleteApp(app);
  }
});
