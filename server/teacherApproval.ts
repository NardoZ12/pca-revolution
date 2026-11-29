import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export interface TeacherApprovalRequest {
  authorization?: string;
  body: unknown;
}

export interface TeacherApprovalResponse {
  status: number;
  body: Record<string, unknown>;
}

interface TeacherApprovalDependencies {
  auth: Auth;
  firestore: Firestore;
}

function getApprovalAdmin(): TeacherApprovalDependencies {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  if (!projectId?.startsWith('demo-')) {
    throw new Error('La aprobación docente requiere un proyecto administrativo demo local.');
  }
  const name = 'pca-teacher-approval';
  const app = getApps().find(candidate => candidate.name === name) ||
    initializeApp({ projectId, credential: applicationDefault() }, name);
  return { auth: getAuth(app), firestore: getFirestore(app) };
}

function bearerToken(value: string | undefined): string {
  const token = value?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw new Error('Inicia sesión para continuar.');
  return token;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function handleTeacherApprovalRequest(
  request: TeacherApprovalRequest,
  overrides?: Partial<TeacherApprovalDependencies>,
): Promise<TeacherApprovalResponse> {
  try {
    const environment = process.env;
    if (environment.NODE_ENV === 'production') {
      throw new Error('La aprobación docente requiere el proyecto administrativo configurado.');
    }
    if (!/^demo-/.test(environment.FIREBASE_ADMIN_PROJECT_ID || '') ||
        !/^(localhost|127\.0\.0\.1):\d+$/.test(environment.FIREBASE_AUTH_EMULATOR_HOST || '') ||
        !/^(localhost|127\.0\.0\.1):\d+$/.test(environment.FIRESTORE_EMULATOR_HOST || '')) {
      throw new Error('La aprobación docente solo está habilitada en emuladores locales.');
    }
    const admin = overrides?.auth && overrides.firestore ? overrides : getApprovalAdmin();
    const auth = admin.auth!;
    const firestore = admin.firestore!;
    const claims: DecodedIdToken = await auth.verifyIdToken(bearerToken(request.authorization), true);
    if (claims.access_admin !== true || claims.email_verified !== true) {
      return { status: 403, body: { error: 'No tienes permiso para aprobar perfiles docentes.' } };
    }
    if (!isRecord(request.body) || typeof request.body.email !== 'string') {
      return { status: 400, body: { error: 'Indica el correo del perfil docente.' } };
    }
    const email = request.body.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return { status: 400, body: { error: 'El correo docente no es válido.' } };
    }
    const approved = request.body.approved === true;
    if (typeof request.body.approved !== 'boolean') {
      return { status: 400, body: { error: 'Indica si se aprueba o rechaza el perfil.' } };
    }
    const safeId = email.replace(/[^a-z0-9]/g, '_');
    const profileRef = firestore.doc(`teachers/${safeId}`);
    const profile = await profileRef.get();
    if (!profile.exists) {
      return { status: 404, body: { error: 'No existe el perfil docente indicado.' } };
    }
    if (profile.get('email')?.trim().toLowerCase() !== email) {
      return { status: 400, body: { error: 'El perfil docente no coincide con el correo indicado.' } };
    }
    await firestore.runTransaction(async transaction => {
      transaction.update(profileRef, {
        isVerified: approved,
        approvalStatus: approved ? 'approved' : 'rejected',
        approvedBy: claims.uid,
        approvalUpdatedAt: FieldValue.serverTimestamp(),
      });
    });
    return {
      status: 200,
      body: { status: approved ? 'approved' : 'rejected', email },
    };
  } catch (error) {
    if (error instanceof Error && /Inicia sesión/.test(error.message)) {
      return { status: 401, body: { error: error.message } };
    }
    return {
      status: 503,
      body: { error: error instanceof Error ? error.message : 'No se pudo actualizar el perfil docente.' },
    };
  }
}
