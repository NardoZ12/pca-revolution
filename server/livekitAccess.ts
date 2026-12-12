import { AccessToken, TrackSource } from 'livekit-server-sdk';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { resolveFirebaseConfig } from '../src/lib/firebaseConfig.ts';

type Role = 'student' | 'teacher';

export interface VerifiedUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

export interface LiveKitAccessDependencies {
  verifyToken(token: string): Promise<VerifiedUser>;
  readDocument(path: string): Promise<Record<string, unknown> | null>;
  apiKey: string;
  apiSecret: string;
  livekitUrl: string;
}

export class LiveKitAccessError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'LiveKitAccessError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function expiresAtMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (isRecord(value) && typeof value.toMillis === 'function') {
    const millis = value.toMillis();
    if (typeof millis === 'number' && Number.isFinite(millis)) return millis;
  }
  return null;
}

function teacherOwnsCourse(
  user: VerifiedUser,
  teacherCourse: Record<string, unknown> | null,
  publicCourse: Record<string, unknown> | null,
  assignment: Record<string, unknown> | null,
): boolean {
  if (publicCourse?.status === 'deleted') return false;
  if (assignment && (assignment.ownerUid !== user.uid || user.email_verified !== true)) return false;
  if (publicCourse?.ownerUid != null && publicCourse.ownerUid !== '' && publicCourse.ownerUid !== user.uid) return false;
  if (teacherCourse && teacherCourse.ownerUid !== user.uid) return false;
  if (publicCourse?.ownerUid === user.uid && user.email_verified === true) return true;
  return assignment?.ownerUid === user.uid ||
    (teacherCourse?.ownerUid === user.uid && publicCourse?.ownerUid === user.uid);
}

export async function issueLiveKitToken(
  authorization: string | undefined,
  body: unknown,
  dependencies: LiveKitAccessDependencies,
): Promise<{ token: string; livekitUrl: string }> {
  const match = authorization?.match(/^Bearer ([^\s]+)$/i);
  if (!match) throw new LiveKitAccessError(401, 'Inicia sesión para entrar al aula.');
  if (!isRecord(body) || typeof body.courseId !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(body.courseId) ||
      (body.role !== 'student' && body.role !== 'teacher')) {
    throw new LiveKitAccessError(400, 'Datos de aula inválidos.');
  }

  let user: VerifiedUser;
  try {
    user = await dependencies.verifyToken(match[1]);
  } catch (error) {
    const code = isRecord(error) ? error.code : undefined;
    if (typeof code === 'string' && [
      'auth/argument-error', 'auth/invalid-argument', 'auth/id-token-expired', 'auth/id-token-revoked',
      'auth/invalid-id-token', 'auth/user-disabled', 'auth/user-not-found',
    ].includes(code)) {
      throw new LiveKitAccessError(401, 'Tu sesión no es válida. Inicia sesión de nuevo.');
    }
    throw error;
  }
  if (!user.uid || !/^[^/\u0000-\u001f]{1,128}$/.test(user.uid) || user.uid === '.' || user.uid === '..') {
    throw new LiveKitAccessError(401, 'Tu sesión no es válida.');
  }

  const courseId = body.courseId;
  const role: Role = body.role;
  const publicCourse = await dependencies.readDocument(`courses/${courseId}`);
  let tokenTtlSeconds = 2 * 60 * 60;
  if (role === 'student') {
    const membership = await dependencies.readDocument(`students/${user.uid}/course_access/${courseId}`);
    const expiresAt = membership?.expiresAt !== undefined
      ? expiresAtMillis(membership.expiresAt)
      : undefined;
    const expiresAtInvalid = membership?.expiresAt !== undefined && expiresAt === null;
    if (membership?.active !== true ||
        (membership.requiresManualCode === true && membership.manualCodeRedeemed !== true) ||
        publicCourse?.status !== 'published' ||
        expiresAtInvalid ||
        (typeof expiresAt === 'number' && expiresAt <= Date.now())) {
      throw new LiveKitAccessError(403, 'No tienes acceso a esta clase.');
    }
    if (typeof expiresAt === 'number') {
      tokenTtlSeconds = Math.min(tokenTtlSeconds, Math.floor((expiresAt - Date.now()) / 1000));
      if (tokenTtlSeconds < 1) throw new LiveKitAccessError(403, 'No tienes acceso a esta clase.');
    }
  } else {
    const teacherCourse = null;
    const assignment = await dependencies.readDocument(`course_owner_assignments/${courseId}`);
    if (!teacherOwnsCourse(user, teacherCourse, publicCourse, assignment)) {
      throw new LiveKitAccessError(403, 'No tienes permiso para dirigir esta clase.');
    }
  }

  let profile: Record<string, unknown> | null = null;
  if (role === 'student') {
    profile = await dependencies.readDocument(`students/${user.uid}`);
    if (profile?.uid !== user.uid) profile = null;
  } else if (user.email) {
    const email = user.email.trim().toLowerCase();
    const safeId = email.replace(/[^a-z0-9]/g, '_');
    profile = await dependencies.readDocument(`teachers/${safeId}`);
    if (profile?.uid !== user.uid || requireString(profile.email)?.toLowerCase() !== email) profile = null;
  }
  const name = (requireString(profile?.displayName) || requireString(user.name) ||
    (role === 'teacher' ? 'Docente' : 'Estudiante')).slice(0, 100);

  const token = new AccessToken(dependencies.apiKey, dependencies.apiSecret, {
    identity: `${role}-${user.uid}`,
    name,
    ttl: tokenTtlSeconds,
  });
  token.addGrant({
    roomJoin: true,
    room: `pca-course-${courseId}`,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canPublishSources: role === 'teacher'
      ? [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE]
      : [TrackSource.CAMERA, TrackSource.MICROPHONE],
  });
  return { token: await token.toJwt(), livekitUrl: dependencies.livekitUrl };
}

function decodeFirestoreValue(value: unknown): unknown {
  if (!isRecord(value)) return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) {
    const timestamp = typeof value.timestampValue === 'string'
      ? Date.parse(value.timestampValue)
      : NaN;
    return Number.isFinite(timestamp) ? timestamp : undefined;
  }
  if ('nullValue' in value) return null;
  return undefined;
}

function decodeFirestoreDocument(document: unknown): Record<string, unknown> | null {
  if (!isRecord(document) || !isRecord(document.fields)) return null;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(document.fields)) {
    const decoded = decodeFirestoreValue(value);
    if (decoded !== undefined) result[key] = decoded;
  }
  return result;
}

export function getLiveKitDependencies(): LiveKitAccessDependencies {
  const livekitApiKey = process.env.LIVEKIT_API_KEY;
  const livekitApiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;
  if (!livekitApiKey || !livekitApiSecret || !livekitUrl) {
    throw new LiveKitAccessError(503, 'LiveKit no está configurado en el servidor.');
  }
  const selectedConfig = resolveFirebaseConfig(
    firebaseConfig,
    process.env.VITE_FIREBASE_CONFIG_JSON,
    process.env.VERCEL_ENV === 'preview',
  );
  const projectId = selectedConfig.projectId;
  if (!projectId) throw new LiveKitAccessError(503, 'Firebase no está configurado en el servidor.');
  const firebaseApiKey = selectedConfig.apiKey;
  if (!firebaseApiKey) throw new LiveKitAccessError(503, 'Firebase no está configurado en el servidor.');
  let idToken = '';
  return {
    apiKey: livekitApiKey,
    apiSecret: livekitApiSecret,
    livekitUrl,
    verifyToken: async token => {
      idToken = token;
      const response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) throw new LiveKitAccessError(401, 'Tu sesión no es válida. Inicia sesión de nuevo.');
      const data: unknown = await response.json();
      if (!isRecord(data) || !Array.isArray(data.users) || data.users.length !== 1 ||
          !isRecord(data.users[0])) {
        throw new LiveKitAccessError(401, 'Tu sesión no es válida. Inicia sesión de nuevo.');
      }
      const user = data.users[0];
      if (typeof user.localId !== 'string') {
        throw new LiveKitAccessError(401, 'Tu sesión no es válida. Inicia sesión de nuevo.');
      }
      const uid: string = user.localId;
      return {
        uid,
        email: typeof user.email === 'string' ? user.email : undefined,
        email_verified: user.emailVerified === true,
        name: typeof user.displayName === 'string' ? user.displayName : undefined,
      };
    },
    readDocument: async path => {
      if (!idToken) throw new LiveKitAccessError(401, 'Tu sesión no es válida.');
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${path.split('/').map(encodeURIComponent).join('/')}`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${idToken}` },
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404 || response.status === 403) return null;
      if (!response.ok) throw new LiveKitAccessError(403, 'No se pudo verificar el acceso al aula.');
      return decodeFirestoreDocument(await response.json());
    },
  };
}

export async function getLiveKitTokenResponse(
  authorization: string | undefined,
  body: unknown,
  getDependencies: () => LiveKitAccessDependencies = getLiveKitDependencies,
): Promise<{ status: number; body: { token: string; livekitUrl: string } | { error: string } }> {
  try {
    return { status: 200, body: await issueLiveKitToken(authorization, body, getDependencies()) };
  } catch (error) {
    if (error instanceof LiveKitAccessError) return { status: error.status, body: { error: error.message } };
    console.error('No se pudo autorizar el acceso al aula.', error instanceof Error ? error.name : 'Error');
    return { status: 503, body: { error: 'No se pudo verificar el acceso al aula. Inténtalo más tarde.' } };
  }
}
