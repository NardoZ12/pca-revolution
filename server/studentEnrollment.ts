import { createHash } from 'node:crypto';
import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { resolveFirebaseConfig } from '../src/lib/firebaseConfig.ts';
import { issuedStudentEnrollmentCodeHashes } from './issuedStudentEnrollmentCodes.ts';

interface EnrollmentUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
}

interface ServerUser {
  email?: string;
  emailVerified: boolean;
  disabled: boolean;
}

export interface StudentEnrollmentDependencies {
  verifyIdToken(token: string): Promise<EnrollmentUser>;
  getUser(uid: string): Promise<ServerUser>;
  redeem(uid: string, email: string, courseId: string, codeHash: string): Promise<{
    courseTitle: string;
    alreadyEnrolled: boolean;
  }>;
  issuedCodeHashes?: ReadonlySet<string>;
}

export interface StudentEnrollmentRequest {
  authorization?: string;
  body: unknown;
}

export interface StudentEnrollmentResponse {
  status: number;
  body: Record<string, unknown>;
}

class EnrollmentError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'EnrollmentError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function hashStudentEnrollmentCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function normalizeStudentEnrollmentCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  if (!/^PCA-(?:[A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/.test(code)) return null;
  return code.slice(4).replace(/-/g, '');
}

function hasActiveAccess(data: DocumentData | undefined): boolean {
  const expiresAt = data?.expiresAt;
  if ((expiresAt !== undefined && !(expiresAt instanceof Timestamp)) ||
      (data?.requiresManualCode !== undefined && typeof data.requiresManualCode !== 'boolean') ||
      (data?.manualCodeRedeemed !== undefined && typeof data.manualCodeRedeemed !== 'boolean')) {
    throw new EnrollmentError(409, 'La matrícula existente requiere revisión de la academia.');
  }
  return data?.active === true &&
    !(data.requiresManualCode === true && data.manualCodeRedeemed !== true) &&
    (expiresAt === undefined || expiresAt.toMillis() > Date.now());
}

function getStudentEnrollmentApp(): App {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const selectedConfig = resolveFirebaseConfig(
    firebaseConfig,
    process.env.VITE_FIREBASE_CONFIG_JSON,
    process.env.VERCEL_ENV === 'preview',
  );
  if (!projectId || projectId !== selectedConfig.projectId) {
    throw new Error('El proyecto de Firebase Admin no coincide con Firebase Auth.');
  }

  const existing = getApps().find(app => app.name === 'pca-student-enrollment');
  if (existing) {
    if (existing.options.projectId !== projectId) {
      throw new Error('La configuración administrativa de matrículas apunta a otro proyecto.');
    }
    return existing;
  }

  let credential = applicationDefault();
  const rawAccount = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
  if (rawAccount) {
    const account: unknown = JSON.parse(rawAccount);
    if (!isRecord(account) || account.project_id !== projectId ||
        typeof account.client_email !== 'string' || typeof account.private_key !== 'string') {
      throw new Error('La credencial administrativa de Firebase no es válida.');
    }
    credential = cert({
      projectId,
      clientEmail: account.client_email,
      privateKey: account.private_key,
    });
  }
  return initializeApp({ projectId, credential }, 'pca-student-enrollment');
}

function firestoreRedeemer(firestore: Firestore): StudentEnrollmentDependencies['redeem'] {
  return async (uid, email, courseId, codeHash) => {
    const codeRef = firestore.doc(`student_enrollment_codes/${codeHash}`);
    const profileRef = firestore.doc(`students/${uid}`);
    const courseRef = firestore.doc(`courses/${courseId}`);
    const accessRef = firestore.doc(`students/${uid}/course_access/${courseId}`);

    return firestore.runTransaction(async transaction => {
      const [code, profile, course, access] = await Promise.all([
        transaction.get(codeRef),
        transaction.get(profileRef),
        transaction.get(courseRef),
        transaction.get(accessRef),
      ]);

      if (code.exists) throw new EnrollmentError(409, 'Este código ya fue utilizado.');
      if (!course.exists || course.get('status') !== 'published') {
        throw new EnrollmentError(404, 'El curso seleccionado ya no está disponible.');
      }
      if (!profile.exists || profile.get('uid') !== uid ||
          typeof profile.get('email') !== 'string' ||
          profile.get('email').trim().toLowerCase() !== email) {
        throw new EnrollmentError(409, 'No se encontró un perfil de estudiante válido. Cierra sesión e inténtalo otra vez.');
      }
      if (profile.get('role') !== 'student') {
        throw new EnrollmentError(403, 'Esta cuenta no tiene un perfil de estudiante.');
      }
      const pendingCourseId = profile.get('pendingCourseId');
      if (typeof pendingCourseId === 'string' && pendingCourseId !== courseId) {
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(pendingCourseId)) {
          throw new EnrollmentError(409, 'El curso seleccionado requiere revisión de la academia.');
        }
        const pendingAccess = await transaction.get(
          firestore.doc(`students/${uid}/course_access/${pendingCourseId}`),
        );
        if (!hasActiveAccess(pendingAccess.data())) {
          throw new EnrollmentError(409, 'El curso no coincide con el seleccionado al registrarte.');
        }
      }

      const enrolledCourses = profile.get('enrolledCourses');
      if (enrolledCourses !== undefined && !Array.isArray(enrolledCourses)) {
        throw new EnrollmentError(409, 'El perfil tiene matrículas en un formato no válido. Contacta con la academia.');
      }

      const accessData = access.exists ? access.data() : undefined;
      const expiresAt = accessData?.expiresAt;
      const alreadyEnrolled = hasActiveAccess(accessData);

      if (!alreadyEnrolled) {
        transaction.create(codeRef, {
          redeemedBy: uid,
          courseId,
          redeemedAt: FieldValue.serverTimestamp(),
        });
        transaction.set(accessRef, {
          active: true,
          source: 'manual_code',
          requiresManualCode: false,
          manualCodeRedeemed: true,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: uid,
          ...(expiresAt instanceof Timestamp ? { expiresAt: FieldValue.delete() } : {}),
        }, { merge: true });
      }
      transaction.set(profileRef, {
        enrolledCourses: FieldValue.arrayUnion(courseId),
        ...(typeof pendingCourseId === 'string' ? { pendingCourseId: FieldValue.delete() } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      return {
        courseTitle: String(course.get('title') || courseId),
        alreadyEnrolled,
      };
    });
  };
}

function defaultDependencies(): StudentEnrollmentDependencies {
  const app = getStudentEnrollmentApp();
  const auth = getAuth(app);
  const firestore = getFirestore(app);
  return {
    verifyIdToken: async token => {
      const claims: DecodedIdToken = await auth.verifyIdToken(token, true);
      return {
        uid: claims.uid,
        email: typeof claims.email === 'string' ? claims.email : undefined,
        email_verified: claims.email_verified === true,
      };
    },
    getUser: async uid => {
      const user = await auth.getUser(uid);
      return {
        email: user.email,
        emailVerified: user.emailVerified,
        disabled: user.disabled,
      };
    },
    redeem: firestoreRedeemer(firestore),
  };
}

export async function redeemStudentEnrollmentCode(
  request: StudentEnrollmentRequest,
  overrides?: StudentEnrollmentDependencies,
): Promise<StudentEnrollmentResponse> {
  try {
    const token = request.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) throw new EnrollmentError(401, 'Inicia sesión para utilizar tu código.');
    if (!isRecord(request.body) || typeof request.body.courseId !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(request.body.courseId)) {
      throw new EnrollmentError(400, 'Selecciona un curso válido.');
    }
    const normalizedCode = normalizeStudentEnrollmentCode(request.body.code);
    if (!normalizedCode) throw new EnrollmentError(400, 'El código no es válido.');
    const codeHash = hashStudentEnrollmentCode(normalizedCode);
    if (!(overrides?.issuedCodeHashes || issuedStudentEnrollmentCodeHashes).has(codeHash)) {
      throw new EnrollmentError(400, 'El código no es válido o ya fue utilizado.');
    }

    const dependencies = overrides || defaultDependencies();
    let user: EnrollmentUser;
    try {
      user = await dependencies.verifyIdToken(token);
    } catch {
      throw new EnrollmentError(401, 'Tu sesión expiró. Inicia sesión de nuevo.');
    }
    if (!user.uid || !user.email || user.email_verified !== true) {
      throw new EnrollmentError(403, 'Confirma tu correo antes de inscribirte.');
    }

    const account = await dependencies.getUser(user.uid);
    if (account.disabled || !account.emailVerified ||
        account.email?.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
      throw new EnrollmentError(403, 'La cuenta debe estar activa y tener el correo confirmado.');
    }

    const result = await dependencies.redeem(
      user.uid,
      user.email.trim().toLowerCase(),
      request.body.courseId,
      codeHash,
    );
    return {
      status: 200,
      body: {
        courseId: request.body.courseId,
        courseTitle: result.courseTitle,
        alreadyEnrolled: result.alreadyEnrolled,
      },
    };
  } catch (error) {
    if (error instanceof EnrollmentError) {
      return { status: error.status, body: { error: error.message } };
    }
    console.error('No se pudo procesar la matrícula con código:', error);
    return {
      status: 503,
      body: { error: 'No se pudo procesar el código. Inténtalo más tarde.' },
    };
  }
}
