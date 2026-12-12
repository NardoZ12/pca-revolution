import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  type User,
} from 'firebase/auth';

export async function changeStudentPassword(
  user: User | null,
  studentUid: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (!user || user.uid !== studentUid || !user.email) {
    throw new Error('Inicia sesión de nuevo para cambiar tu contraseña.');
  }
  if (!user.providerData.some(provider => provider.providerId === 'password')) {
    throw new Error('Esta cuenta no tiene acceso con contraseña. Usa tu proveedor de inicio de sesión.');
  }
  if (!currentPassword) throw new Error('Introduce tu contraseña actual.');
  if (newPassword.length < 8) throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
  if (newPassword === currentPassword) throw new Error('La nueva contraseña debe ser diferente de la actual.');

  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  await updatePassword(user, newPassword);
}
