import { auth } from './firebase.ts';

export async function redeemStudentCourseCode(code: string, courseId: string): Promise<{
  courseId: string;
  courseTitle: string;
  alreadyEnrolled: boolean;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sesión para inscribirte.');
  if (!user.emailVerified) throw new Error('Confirma tu correo antes de inscribirte.');

  const token = await user.getIdToken(true);
  const response = await fetch('/api/student/redeem-code', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ code, courseId }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null &&
      'error' in payload && typeof payload.error === 'string'
      ? payload.error
      : 'No se pudo validar el código.';
    throw new Error(message);
  }
  if (typeof payload !== 'object' || payload === null ||
      !('courseId' in payload) || payload.courseId !== courseId ||
      !('courseTitle' in payload) || typeof payload.courseTitle !== 'string' ||
      !('alreadyEnrolled' in payload) || typeof payload.alreadyEnrolled !== 'boolean') {
    throw new Error('El servidor devolvió una respuesta de matrícula no válida.');
  }
  return {
    courseId: payload.courseId,
    courseTitle: payload.courseTitle,
    alreadyEnrolled: payload.alreadyEnrolled,
  };
}
