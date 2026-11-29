import type { Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

export interface CourseAccessChange {
  adminIdToken: string;
  studentUid: string;
  courseId: string;
  active: boolean;
  reason: string;
}

function assertTestEnvironment(auth: Auth): void {
  const projectId = auth.app.options.projectId;
  const isLocalHost = (value: string | undefined) => /^(localhost|127\.0\.0\.1):\d+$/.test(value || '');
  if (process.env.NODE_ENV === 'production' || !projectId?.startsWith('demo-') ||
      !isLocalHost(process.env.FIREBASE_AUTH_EMULATOR_HOST) ||
      !isLocalHost(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error('La gestión de matrículas solo está habilitada en emuladores locales de prueba.');
  }
}

export async function changeTestCourseAccess(
  auth: Auth,
  change: CourseAccessChange,
): Promise<'changed' | 'unchanged'> {
  assertTestEnvironment(auth);
  if (typeof change.adminIdToken !== 'string' || !change.adminIdToken ||
      typeof change.studentUid !== 'string' || !/^[^/\u0000-\u001f]{1,128}$/.test(change.studentUid) ||
      change.studentUid === '.' || change.studentUid === '..' ||
      typeof change.courseId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(change.courseId) ||
      typeof change.active !== 'boolean' || typeof change.reason !== 'string' ||
      !change.reason.trim() || change.reason.trim().length > 200) {
    throw new Error('Los datos de la matrícula no son válidos.');
  }

  const admin = await auth.verifyIdToken(change.adminIdToken, true);
  if (admin.access_admin !== true || admin.email_verified !== true) {
    throw new Error('No tienes permiso para gestionar matrículas.');
  }
  if (change.active) {
    const student = await auth.getUser(change.studentUid);
    if (student.disabled || !student.email || !student.emailVerified) {
      throw new Error('El estudiante debe tener una cuenta activa con correo verificado.');
    }
  }

  const firestore = getFirestore(auth.app);
  const accessRef = firestore.doc(`students/${change.studentUid}/course_access/${change.courseId}`);
  const courseRef = firestore.doc(`courses/${change.courseId}`);
  const auditRef = firestore.collection('course_access_audit').doc();
  return firestore.runTransaction(async transaction => {
    const access = await transaction.get(accessRef);
    const course = change.active ? await transaction.get(courseRef) : null;
    if (course && (!course.exists || course.get('status') !== 'published')) {
      throw new Error('El curso debe estar publicado para conceder acceso.');
    }
    if (access.exists && typeof access.get('active') !== 'boolean') {
      throw new Error('La matrícula existente contiene datos inválidos y necesita revisión.');
    }
    if ((access.exists && access.get('active') === change.active) || (!access.exists && !change.active)) {
      return 'unchanged';
    }
    transaction.set(accessRef, {
      active: change.active,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: admin.uid,
    }, { merge: true });
    transaction.create(auditRef, {
      studentUid: change.studentUid,
      courseId: change.courseId,
      active: change.active,
      actorUid: admin.uid,
      reason: change.reason.trim(),
      createdAt: FieldValue.serverTimestamp(),
    });
    return 'changed';
  });
}
