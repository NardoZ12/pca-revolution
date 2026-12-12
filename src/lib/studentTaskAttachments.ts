import { deleteObject, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from './firebase';
import {
  createStudentTaskAttachmentPath,
  isStudentTaskAttachmentPath,
  validateStudentTaskAttachment,
} from './studentTaskAttachmentPolicy';

export async function uploadStudentTaskAttachment(
  file: File,
  courseId: string,
  submissionId: string,
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sesión antes de adjuntar un archivo.');
  const { extension, contentType } = validateStudentTaskAttachment(file);
  const path = createStudentTaskAttachmentPath(user.uid, courseId, submissionId, extension);
  await uploadBytes(ref(storage, path), file, {
    contentType,
    customMetadata: { studentUid: user.uid, courseId, submissionId },
  });
  return path;
}

export async function deletePendingStudentTaskAttachment(path: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isStudentTaskAttachmentPath(path) ||
      path.split('/')[1] !== user.uid) {
    throw new Error('No tienes permiso para eliminar este archivo adjunto.');
  }
  await deleteObject(ref(storage, path));
}

export async function getStudentTaskAttachmentUrl(submissionId: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sesión antes de descargar un archivo.');
  if (!/^sub_[a-zA-Z0-9_-]{1,120}$/.test(submissionId)) {
    throw new Error('La entrega solicitada no es válida.');
  }

  const token = await user.getIdToken();
  const response = await fetch(
    `/api/submissions/attachment-url?submissionId=${encodeURIComponent(submissionId)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
  );
  const body: unknown = await response.json();
  if (!response.ok || typeof body !== 'object' || body === null ||
      !('url' in body) || typeof body.url !== 'string') {
    const message = typeof body === 'object' && body !== null &&
      'error' in body && typeof body.error === 'string'
      ? body.error
      : 'No se pudo obtener el archivo adjunto.';
    throw new Error(message);
  }
  return body.url;
}
