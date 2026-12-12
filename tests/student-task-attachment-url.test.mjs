import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getStudentTaskAttachmentUrl } from '../server/studentTaskAttachment.ts';

const submissionId = 'sub_123_abcd';
const submission = {
  studentId: 'student-a',
  courseId: 'course-a',
  attachmentName: 'tarea final.pdf',
  attachmentPath: `student-submissions/student-a/course-a/${submissionId}/attachment.pdf`,
};

function dependencies(overrides = {}) {
  return {
    verifyIdToken: async token => ({
      uid: token === 'student' ? 'student-a' : token === 'teacher' ? 'teacher-a' : 'stranger',
      email_verified: token !== 'unverified',
    }),
    isVerifiedUser: async () => true,
    getSubmission: async () => submission,
    ownsCourse: async uid => uid === 'teacher-a',
    createSignedUrl: async () => 'https://storage.example.test/signed-file',
    ...overrides,
  };
}

test('solo la cuenta propietaria o el docente asignado obtiene un enlace temporal', async () => {
  const student = await getStudentTaskAttachmentUrl(
    { authorization: 'Bearer student', submissionId },
    dependencies(),
  );
  assert.equal(student.status, 200);
  assert.equal(student.body.url, 'https://storage.example.test/signed-file');

  const teacher = await getStudentTaskAttachmentUrl(
    { authorization: 'Bearer teacher', submissionId },
    dependencies(),
  );
  assert.equal(teacher.status, 200);

  const stranger = await getStudentTaskAttachmentUrl(
    { authorization: 'Bearer stranger', submissionId },
    dependencies(),
  );
  assert.equal(stranger.status, 403);
});

test('el endpoint exige sesión y correo verificado', async () => {
  const missingSession = await getStudentTaskAttachmentUrl({ submissionId }, dependencies());
  assert.equal(missingSession.status, 401);

  const unverified = await getStudentTaskAttachmentUrl(
    { authorization: 'Bearer unverified', submissionId },
    dependencies({ isVerifiedUser: async () => false }),
  );
  assert.equal(unverified.status, 403);
});

test('el enlace no se emite si la ruta no pertenece a la entrega ni si falta el archivo', async () => {
  const mismatchedPath = await getStudentTaskAttachmentUrl(
    { authorization: 'Bearer student', submissionId },
    dependencies({
      getSubmission: async () => ({
        ...submission,
        attachmentPath: 'student-submissions/student-b/course-a/sub_other/attachment.pdf',
      }),
    }),
  );
  assert.equal(mismatchedPath.status, 404);

  const missingFile = await getStudentTaskAttachmentUrl(
    { authorization: 'Bearer student', submissionId },
    dependencies({ createSignedUrl: async () => null }),
  );
  assert.equal(missingFile.status, 404);
});
