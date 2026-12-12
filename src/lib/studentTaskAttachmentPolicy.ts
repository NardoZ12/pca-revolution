export const MAX_STUDENT_TASK_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const attachmentTypes = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

export type StudentTaskAttachmentExtension = keyof typeof attachmentTypes;

function isAttachmentExtension(value: string | undefined): value is StudentTaskAttachmentExtension {
  return value !== undefined && Object.prototype.hasOwnProperty.call(attachmentTypes, value);
}

export function validateStudentTaskAttachment(file: Pick<File, 'name' | 'size' | 'type'>): {
  extension: StudentTaskAttachmentExtension;
  contentType: string;
} {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!isAttachmentExtension(extension)) {
    throw new Error('Solo se permiten archivos PDF, DOC o DOCX.');
  }
  if (!Number.isFinite(file.size) || file.size <= 0 ||
      file.size > MAX_STUDENT_TASK_ATTACHMENT_BYTES) {
    throw new Error('El archivo debe tener un tamaño máximo de 10 MB.');
  }

  const contentType = attachmentTypes[extension];
  if (file.type && file.type !== contentType) {
    throw new Error('El tipo del archivo no coincide con su extensión.');
  }
  return { extension, contentType };
}

export function createStudentTaskAttachmentPath(
  studentUid: string,
  courseId: string,
  submissionId: string,
  extension: StudentTaskAttachmentExtension,
): string {
  if (!/^[^/\u0000-\u001f]{1,128}$/.test(studentUid) ||
      studentUid === '.' || studentUid === '..' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(courseId) ||
      !/^sub_[a-zA-Z0-9_-]{1,120}$/.test(submissionId) ||
      !Object.prototype.hasOwnProperty.call(attachmentTypes, extension)) {
    throw new Error('No se pudo preparar la ruta segura del archivo.');
  }
  return `student-submissions/${studentUid}/${courseId}/${submissionId}/attachment.${extension}`;
}

export function isStudentTaskAttachmentPath(path: string): boolean {
  const studentUid = path.split('/')[1];
  return studentUid !== '.' && studentUid !== '..' &&
    /^student-submissions\/[^/\u0000-\u001f]{1,128}\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}\/sub_[a-zA-Z0-9_-]{1,120}\/attachment\.(pdf|doc|docx)$/.test(path);
}
