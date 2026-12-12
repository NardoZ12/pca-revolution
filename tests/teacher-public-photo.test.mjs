import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

if (!/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
  throw new Error('Esta prueba requiere un emulador Firestore local aislado.');
}

let environment;
const photo = 'data:image/png;base64,aGVsbG8=';
const profileId = 'profesor_example_test';
before(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-pca-photo-isolated',
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
  });
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'teachers', profileId), {
      uid: 'teacher-a', email: 'profesor@example.test', displayName: 'Profesora',
      specialty: 'Inglés', bio: '', phone: '', role: 'teacher', isVerified: true,
    });
  });
});
after(async () => environment?.cleanup());

test('solo el docente verificado puede publicar su foto, sin exponer su perfil privado', async () => {
  const owner = environment.authenticatedContext('teacher-a', {
    email: 'profesor@example.test', email_verified: true,
  }).firestore();
  const other = environment.authenticatedContext('teacher-b', {
    email: 'other@example.test', email_verified: true,
  }).firestore();
  const unverified = environment.authenticatedContext('teacher-a', {
    email: 'profesor@example.test', email_verified: false,
  }).firestore();
  const anonymous = environment.unauthenticatedContext().firestore();
  const ownerPhoto = doc(owner, 'public_teacher_photos', 'teacher-a');
  const data = { profileId, avatarUrl: photo, updatedAt: serverTimestamp() };
  await assertFails(setDoc(ownerPhoto, data));
  const batch = writeBatch(owner);
  batch.update(doc(owner, 'teachers', profileId), { avatarUrl: photo, updatedAt: serverTimestamp() });
  batch.set(ownerPhoto, data);
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDoc(doc(anonymous, 'public_teacher_photos', 'teacher-a')));
  await assertFails(getDoc(doc(anonymous, 'teachers', profileId)));
  await assertFails(setDoc(doc(other, 'public_teacher_photos', 'teacher-a'), data));
  await assertFails(setDoc(doc(unverified, 'public_teacher_photos', 'teacher-a'), data));
  await assertFails(setDoc(ownerPhoto, { ...data, phone: '123' }));
  await assertFails(updateDoc(ownerPhoto, { avatarUrl: 'https://example.test/a.png', updatedAt: serverTimestamp() }));
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'teachers', profileId), { isVerified: false });
  });
  await assertFails(setDoc(ownerPhoto, data));
});
