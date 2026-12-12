import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  MAX_STUDENT_TASK_ATTACHMENT_BYTES,
  createStudentTaskAttachmentPath,
  isStudentTaskAttachmentPath,
  validateStudentTaskAttachment,
} from '../src/lib/studentTaskAttachmentPolicy.ts';

test('la política acepta PDF, DOC y DOCX dentro del límite', () => {
  for (const [name, type] of [
    ['tarea.pdf', 'application/pdf'],
    ['tarea.doc', 'application/msword'],
    ['tarea.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ]) {
    assert.equal(validateStudentTaskAttachment({ name, type, size: MAX_STUDENT_TASK_ATTACHMENT_BYTES }).contentType, type);
  }
});

test('la política rechaza extensiones desconocidas, tipos falsificados y archivos fuera del límite', () => {
  assert.throws(() => validateStudentTaskAttachment({ name: 'archivo.constructor', type: '', size: 10 }));
  assert.throws(() => validateStudentTaskAttachment({ name: 'tarea.pdf', type: 'text/plain', size: 10 }));
  assert.throws(() => validateStudentTaskAttachment({
    name: 'tarea.pdf',
    type: 'application/pdf',
    size: MAX_STUDENT_TASK_ATTACHMENT_BYTES + 1,
  }));
});

test('las rutas admiten solo el formato de entrega previsto', () => {
  const path = createStudentTaskAttachmentPath('student-a', 'course-a', 'sub_123_abcd', 'docx');
  assert.equal(path, 'student-submissions/student-a/course-a/sub_123_abcd/attachment.docx');
  assert.equal(isStudentTaskAttachmentPath(path), true);
  assert.equal(isStudentTaskAttachmentPath('student-submissions/student-a/course-a/sub_123/other.pdf'), false);
  assert.equal(isStudentTaskAttachmentPath('student-submissions/../course-a/sub_123/attachment.pdf'), false);
  assert.throws(() => createStudentTaskAttachmentPath('../student', 'course-a', 'sub_123', 'pdf'));
});
