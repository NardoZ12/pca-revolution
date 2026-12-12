import { doc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from './firebase.ts';

const maxImageBytes = 600_000;

export async function saveTeacherPublicPhoto(teacherUid: string, file: File): Promise<string> {
  const user = auth.currentUser;
  if (!user || user.uid !== teacherUid || !user.email) {
    throw new Error('Inicia sesión nuevamente para actualizar tu foto.');
  }
  if (!user.emailVerified) {
    throw new Error('Confirma tu correo antes de actualizar tu foto.');
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > maxImageBytes) {
    throw new Error('Selecciona una imagen JPG, PNG o WebP de hasta 600 KB.');
  }
  const avatarUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('No se pudo leer la imagen.'));
      } else {
        resolve(reader.result);
      }
    };
    reader.readAsDataURL(file);
  });
  const profileId = user.email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  const batch = writeBatch(db);
  batch.update(doc(db, 'teachers', profileId), { avatarUrl, updatedAt: serverTimestamp() });
  batch.set(doc(db, 'public_teacher_photos', user.uid), {
    profileId,
    avatarUrl,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return avatarUrl;
}

export function watchTeacherPublicPhoto(
  teacherUid: string,
  onChange: (avatarUrl: string | null) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(doc(db, 'public_teacher_photos', teacherUid), snapshot => {
    const value: unknown = snapshot.data()?.avatarUrl;
    if (value !== undefined && typeof value !== 'string') {
      onError(new Error('La foto del docente contiene datos inválidos.'));
      return;
    }
    onChange(value || null);
  }, onError);
}
