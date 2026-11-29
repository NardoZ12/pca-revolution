import { Room } from 'livekit-client';
import { auth } from './firebase.ts';

export interface LiveKitSession {
  room: Room;
  livekitUrl: string;
  token: string;
}

export async function createLiveKitSession(params: {
  courseId: string;
  role: 'teacher' | 'student';
}): Promise<LiveKitSession> {
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sesión para entrar al aula.');
  const idToken = await user.getIdToken();
  const response = await fetch('/api/livekit/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'No se pudo obtener acceso al aula LiveKit.');
  }

  const { token, livekitUrl } = await response.json();
  if (!token || !livekitUrl) {
    throw new Error('El servidor no devolvió una sesión LiveKit válida.');
  }

  const room = new Room({
    adaptiveStream: true,
    dynacast: true,
  });

  await room.connect(livekitUrl, token);
  return { room, livekitUrl, token };
}
