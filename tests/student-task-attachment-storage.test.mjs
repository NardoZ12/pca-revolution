import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';

const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST?.split(':');
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST?.split(':');
if (!storageHost || !firestoreHost) {
  throw new Error('Estas pruebas requieren los emuladores locales de Storage y Firestore.');
}

const projectId = process.env.GCLOUD_PROJECT || 'demo-pca-course-security';
let environment;
let sequence = 0;
const pathFor = (uid, id) => `student-submissions/${uid}/course-a/${id}/attachment.pdf`;
const fileContent = new Uint8Array([37, 80, 68, 70]);

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: firestoreHost[0],
      port: Number(firestoreHost[1]),
      rules: await readFile('firestore.rules', 'utf8'),
    },
    storage: {
      host: storageHost[0],
      port: Number(storageHost[1]),
      rules: await readFile('storage.rules', 'utf8'),
    },
  });
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'courses/course-a'), {
      status: 'published',
      ownerUid: 'teacher-a',
    });
    await setDoc(doc(context.firestore(), 'students/student-a/course_access/course-a'), {
      active: true,
    });
  });
});

after(async () => {
  await environment?.cleanup();
});

test('el estudiante inscrito carga y lee su archivo; otros usuarios no pueden leerlo', async () => {
  const id = `sub_storage_${sequence++}`;
  const path = pathFor('student-a', id);
  const student = environment.authenticatedContext('student-a', { email_verified: true }).storage();
  await uploadBytes(ref(student, path), fileContent, { contentType: 'application/pdf' });
  assert.deepEqual([...Buffer.from(await getBytes(ref(student, path)))], [...fileContent]);

  const stranger = environment.authenticatedContext('stranger', { email_verified: true }).storage();
  await assert.rejects(getBytes(ref(stranger, path)));

  const teacher = environment.authenticatedContext('teacher-a', { email_verified: true }).storage();
  assert.deepEqual([...Buffer.from(await getBytes(ref(teacher, path)))], [...fileContent]);

  await assert.rejects(uploadBytes(
    ref(student, path),
    new Uint8Array([1]),
    { contentType: 'application/pdf' },
  ));
});

test('las reglas bloquean rutas suplantadas, MIME incorrecto y archivos sobre 10 MB', async () => {
  const student = environment.authenticatedContext('student-a', { email_verified: true }).storage();
  const unverified = environment.authenticatedContext('student-a').storage();
  await assert.rejects(uploadBytes(
    ref(unverified, pathFor('student-a', `sub_storage_${sequence++}`)),
    fileContent,
    { contentType: 'application/pdf' },
  ));
  await assert.rejects(uploadBytes(
    ref(student, pathFor('student-b', `sub_storage_${sequence++}`)),
    fileContent,
    { contentType: 'application/pdf' },
  ));
  await assert.rejects(uploadBytes(
    ref(student, `student-submissions/student-a/course-a/sub_storage_${sequence++}/attachment.pdf`),
    fileContent,
    { contentType: 'text/plain' },
  ));
  await assert.rejects(uploadBytes(
    ref(student, `student-submissions/student-a/course-a/sub_storage_${sequence++}/attachment.pdf`),
    new Uint8Array(10 * 1024 * 1024 + 1),
    { contentType: 'application/pdf' },
  ));
});

test('un archivo pendiente puede borrarse, pero una entrega enviada queda protegida', async () => {
  const pendingId = `sub_storage_${sequence++}`;
  const pendingPath = pathFor('student-a', pendingId);
  const student = environment.authenticatedContext('student-a', { email_verified: true }).storage();
  await uploadBytes(ref(student, pendingPath), fileContent, { contentType: 'application/pdf' });
  await deleteObject(ref(student, pendingPath));

  const id = `sub_storage_${sequence++}`;
  const path = pathFor('student-a', id);
  await uploadBytes(ref(student, path), fileContent, { contentType: 'application/pdf' });

  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), `submissions/${id}`), {
      studentId: 'student-a',
      courseId: 'course-a',
    });
  });
  await assert.rejects(deleteObject(ref(student, path)));
});

test('solo una cuenta con correo verificado registra la entrega y los metadatos del adjunto', async () => {
  const id = `sub_storage_${sequence++}`;
  const data = {
    id,
    studentId: 'student-a',
    studentName: 'Estudiante',
    courseId: 'course-a',
    courseTitle: 'Curso',
    topicId: 'task-a',
    topicTitle: 'Tarea',
    submittedAt: 'Ahora',
    status: 'pending',
    submissionText: 'Respuesta',
    attachmentName: 'tarea.pdf',
    attachmentPath: pathFor('student-a', id),
    createdAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };
  const unverified = environment.authenticatedContext('student-a').firestore();
  await assert.rejects(setDoc(doc(unverified, `submissions/${id}`), data));

  const verified = environment.authenticatedContext('student-a', { email_verified: true }).firestore();
  await setDoc(doc(verified, `submissions/${id}`), data);

  const missingName = environment.authenticatedContext('student-a', { email_verified: true }).firestore();
  const dataWithoutAttachmentName = { ...data };
  delete dataWithoutAttachmentName.attachmentName;
  await assert.rejects(setDoc(doc(missingName, `submissions/sub_missing_attachment_name`), {
    ...dataWithoutAttachmentName,
    id: 'sub_missing_attachment_name',
    attachmentPath: `student-submissions/student-a/course-a/sub_missing_attachment_name/attachment.pdf`,
    updatedAt: serverTimestamp(),
  }));
});
