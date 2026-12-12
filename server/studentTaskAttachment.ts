import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { resolveFirebaseConfig } from '../src/lib/firebaseConfig.ts';
import { isStudentTaskAttachmentPath } from '../src/lib/studentTaskAttachmentPolicy.ts';

interface AttachmentUser {
  uid: string;
  email_verified?: boolean;
}

interface AttachmentSubmission {
  studentId?: unknown;
  courseId?: unknown;
  attachmentPath?: unknown;
  attachmentName?: unknown;
}

export interface StudentTaskAttachmentDependencies {
  verifyIdToken(token: string): Promise<AttachmentUser>;
  isVerifiedUser(uid: string): Promise<boolean>;
  getSubmission(submissionId: string): Promise<AttachmentSubmission | null>;
  ownsCourse(uid: string, courseId: string): Promise<boolean>;
  createSignedUrl(path: string, fileName: string): Promise<string | null>;
}

export interface StudentTaskAttachmentRequest {
  authorization?: string;
  submissionId: unknown;
}

export interface StudentTaskAttachmentResponse {
  status: number;
  body: Record<string, unknown>;
}

class AttachmentRequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'AttachmentRequestError';
  }
}

function bearerToken(value: string | undefined): string {
  const token = value?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw new AttachmentRequestError(401, 'Inicia sesión para descargar el archivo.');
  return token;
}

function getAttachmentApp(): App {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const selectedConfig = resolveFirebaseConfig(
    firebaseConfig,
    process.env.VITE_FIREBASE_CONFIG_JSON,
    process.env.VERCEL_ENV === 'preview',
  );
  if (!projectId || projectId !== selectedConfig.projectId) {
    throw new Error('El proyecto de Firebase Admin no coincide con Firebase Auth.');
  }
  if (typeof selectedConfig.storageBucket !== 'string' || !selectedConfig.storageBucket) {
    throw new Error('Falta el bucket de Firebase Storage.');
  }

  const name = 'pca-student-task-attachment';
  const existing = getApps().find(app => app.name === name);
  if (existing) {
    if (existing.options.projectId !== projectId) {
      throw new Error('La configuración administrativa apunta a otro proyecto.');
    }
    return existing;
  }

  let credential = applicationDefault();
  const rawAccount = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
  if (rawAccount) {
    const account: unknown = JSON.parse(rawAccount);
    if (typeof account !== 'object' || account === null || Array.isArray(account) ||
        !('project_id' in account) || account.project_id !== projectId ||
        !('client_email' in account) || typeof account.client_email !== 'string' ||
        !('private_key' in account) || typeof account.private_key !== 'string') {
      throw new Error('La credencial administrativa de Firebase no es válida.');
    }
    credential = cert({
      projectId,
      clientEmail: account.client_email,
      privateKey: account.private_key,
    });
  }
  return initializeApp({ projectId, credential, storageBucket: selectedConfig.storageBucket }, name);
}

function createDefaultDependencies(): StudentTaskAttachmentDependencies {
  const app = getAttachmentApp();
  const auth = getAuth(app);
  const firestore = getFirestore(app);
  const bucket = getStorage(app).bucket();

  return {
    verifyIdToken: async token => {
      const claims = await auth.verifyIdToken(token, true);
      return { uid: claims.uid, email_verified: claims.email_verified };
    },
    isVerifiedUser: async uid => (await auth.getUser(uid)).emailVerified,
    getSubmission: async submissionId => {
      const snapshot = await firestore.doc(`submissions/${submissionId}`).get();
      return snapshot.exists ? snapshot.data() as AttachmentSubmission : null;
    },
    ownsCourse: async (uid, courseId) => {
      const courseRef = firestore.doc(`courses/${courseId}`);
      const assignmentRef = firestore.doc(`course_owner_assignments/${courseId}`);
      const teacherCourseRef = firestore.doc(`teacher_courses/${courseId}`);
      const [course, assignment, teacherCourse] = await firestore.getAll(
        courseRef,
        assignmentRef,
        teacherCourseRef,
      );
      if (!course.exists || course.get('status') !== 'published') return false;
      const courseOwnerUid = course.get('ownerUid');
      if (courseOwnerUid !== '' && courseOwnerUid !== null && courseOwnerUid !== uid) return false;
      if (assignment.exists && assignment.get('ownerUid') !== uid) return false;
      if (teacherCourse.exists && teacherCourse.get('ownerUid') !== uid) return false;
      return (assignment.exists && assignment.get('ownerUid') === uid) ||
        (teacherCourse.exists &&
          teacherCourse.get('ownerUid') === uid &&
          courseOwnerUid === uid);
    },
    createSignedUrl: async (path, fileName) => {
      const file = bucket.file(path);
      const [exists] = await file.exists();
      if (!exists) return null;
      const safeFileName = fileName.replace(/[^\w.-]/g, '_').slice(0, 120) || 'adjunto';
      const [url] = await file.getSignedUrl({
        action: 'read',
        expires: Date.now() + 60_000,
        responseDisposition: `attachment; filename="${safeFileName}"`,
      });
      return url;
    },
  };
}

export async function getStudentTaskAttachmentUrl(
  request: StudentTaskAttachmentRequest,
  overrides?: StudentTaskAttachmentDependencies,
): Promise<StudentTaskAttachmentResponse> {
  try {
    if (typeof request.submissionId !== 'string' ||
        !/^sub_[a-zA-Z0-9_-]{1,120}$/.test(request.submissionId)) {
      throw new AttachmentRequestError(400, 'La entrega solicitada no es válida.');
    }
    const token = bearerToken(request.authorization);
    const dependencies = overrides ?? createDefaultDependencies();
    const user = await dependencies.verifyIdToken(token);
    if (user.email_verified !== true || !(await dependencies.isVerifiedUser(user.uid))) {
      throw new AttachmentRequestError(403, 'Confirma tu correo para acceder al archivo.');
    }

    const submission = await dependencies.getSubmission(request.submissionId);
    if (!submission || typeof submission.studentId !== 'string' ||
        typeof submission.courseId !== 'string' ||
        typeof submission.attachmentPath !== 'string' ||
        !isStudentTaskAttachmentPath(submission.attachmentPath)) {
      throw new AttachmentRequestError(404, 'No se encontró un archivo adjunto válido.');
    }
    const expectedPrefix =
      `student-submissions/${submission.studentId}/${submission.courseId}/${request.submissionId}/`;
    if (!submission.attachmentPath.startsWith(expectedPrefix)) {
      throw new AttachmentRequestError(404, 'No se encontró un archivo adjunto válido.');
    }

    if (user.uid !== submission.studentId &&
        !(await dependencies.ownsCourse(user.uid, submission.courseId))) {
      throw new AttachmentRequestError(403, 'No tienes permiso para acceder a este archivo.');
    }

    const fileName = typeof submission.attachmentName === 'string'
      ? submission.attachmentName
      : 'adjunto';
    const url = await dependencies.createSignedUrl(submission.attachmentPath, fileName);
    if (!url) throw new AttachmentRequestError(404, 'El archivo adjunto ya no está disponible.');
    return { status: 200, body: { url } };
  } catch (error) {
    if (error instanceof AttachmentRequestError) {
      return { status: error.status, body: { error: error.message } };
    }
    console.error('No se pudo generar el acceso al archivo adjunto de la entrega.', error);
    return {
      status: 503,
      body: { error: 'No se pudo obtener el archivo ahora. Inténtalo de nuevo más tarde.' },
    };
  }
}
