import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const emulatorHosts = [
  process.env.FIREBASE_AUTH_EMULATOR_HOST,
  process.env.FIRESTORE_EMULATOR_HOST,
  process.env.STORAGE_EMULATOR_HOST,
];

if (!projectId?.startsWith('demo-') ||
    emulatorHosts.some(host => !/^(127\.0\.0\.1|localhost):\d+$/.test(host || ''))) {
  throw new Error('Las cuentas de prueba solo se pueden crear en emuladores locales de un proyecto demo.');
}

const app = getApps().find(candidate => candidate.name === 'pca-dashboard-emulator-seed') ||
  initializeApp({ projectId }, 'pca-dashboard-emulator-seed');
const auth = getAuth(app);
const firestore = getFirestore(app);
const password = 'PcaDemo-Only-2026!';
const courseId = 'ingles-bilingue-caribe';
const courseTitle = 'Inglés Bilingüe & Inmersión para Hotelería y Negocios';

async function ensureUser(email: string, displayName: string) {
  try {
    const user = await auth.getUserByEmail(email);
    return await auth.updateUser(user.uid, { emailVerified: true, password, displayName, disabled: false });
  } catch (error) {
    if (typeof error !== 'object' || error === null || !('code' in error) ||
        error.code !== 'auth/user-not-found') {
      throw error;
    }
    return auth.createUser({ email, emailVerified: true, password, displayName, disabled: false });
  }
}

const [student, teacher] = await Promise.all([
  ensureUser('pca.student@example.test', 'Estudiante de Prueba PCA'),
  ensureUser('pca.teacher@example.test', 'Docente de Prueba PCA'),
]);
const teacherProfileId = teacher.email!.replace(/[^a-z0-9]/g, '_');
const teacherCourse = {
  id: courseId,
  title: courseTitle,
  category: 'Idiomas',
  price: 34.98,
  status: 'published',
  enrolledStudentsCount: 1,
  rating: 5,
  thumbnail: '',
  description: 'Curso ficticio aislado para validar los dashboards con emuladores.',
  level: 'Intermedio',
  proCaribeEligible: true,
  units: [],
};
const now = new Date().toISOString();

await firestore.doc(`courses/${courseId}`).set({
  id: courseId,
  title: courseTitle,
  description: teacherCourse.description,
  status: 'published',
  ownerUid: teacher.uid,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc(`teacher_courses/${courseId}`).set({
  ownerUid: teacher.uid,
  course: teacherCourse,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc(`course_owner_assignments/${courseId}`).set({
  ownerUid: teacher.uid,
});
await firestore.doc(`students/${student.uid}`).set({
  uid: student.uid,
  email: student.email,
  displayName: student.displayName,
  role: 'student',
  plan: 'free_trial',
  enrolledCourses: [],
  pendingCourseId: courseId,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc(`students/${student.uid}/course_access/${courseId}`).set({
  active: true,
  source: 'manual_code',
  requiresManualCode: false,
  manualCodeRedeemed: true,
  updatedAt: FieldValue.serverTimestamp(),
  updatedBy: student.uid,
});
await firestore.doc(`teachers/${teacherProfileId}`).set({
  uid: teacher.uid,
  email: teacher.email,
  displayName: teacher.displayName,
  specialty: 'Docente de prueba',
  bio: 'Perfil aislado para validar los dashboards con emuladores.',
  phone: '',
  payoutMethod: 'bank_transfer',
  isVerified: true,
  role: 'teacher',
  activeCoursesCount: 1,
  totalStudents: 1,
  rating: 5,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc('tasks/task_emulator_demo').set({
  id: 'task_emulator_demo',
  courseId,
  courseTitle,
  title: 'Entrega de prueba local',
  description: 'Usa este ejercicio para probar entregas desde el dashboard local.',
  dueDate: now.slice(0, 10),
  points: 100,
  teacherId: teacher.uid,
  teacherName: teacher.displayName,
  createdAt: now,
  createdAtIso: now,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc('tasks/task_emulator_submit').set({
  id: 'task_emulator_submit',
  courseId,
  courseTitle,
  title: 'Tarea sin entregar (prueba)',
  description: 'Entrega una respuesta para comprobar el envío desde el panel.',
  dueDate: now.slice(0, 10),
  points: 100,
  teacherId: teacher.uid,
  teacherName: teacher.displayName,
  createdAt: now,
  createdAtIso: now,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc('submissions/sub_emulator_demo').set({
  id: 'sub_emulator_demo',
  studentId: student.uid,
  studentName: student.displayName,
  courseId,
  courseTitle,
  topicId: 'task_emulator_demo',
  topicTitle: 'Entrega de prueba local',
  submittedAt: now,
  status: 'pending',
  submissionText: 'Respuesta inicial del estudiante de prueba.',
  createdAtIso: now,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc('justifications/just_emulator_demo').set({
  id: 'just_emulator_demo',
  studentId: student.uid,
  studentName: student.displayName,
  courseId,
  courseTitle,
  classDate: now.slice(0, 10),
  reason: 'Prueba automatizada del flujo de revisión.',
  status: 'pending',
  submittedAt: now,
  createdAtIso: now,
  updatedAt: FieldValue.serverTimestamp(),
});
await firestore.doc('announcements/anc_emulator_demo').set({
  id: 'anc_emulator_demo',
  courseId,
  courseTitle,
  title: 'Aviso de prueba local',
  content: 'Aviso visible solo en el emulador.',
  priority: 'normal',
  viewsCount: 0,
  createdAt: now,
  createdAtIso: now,
  updatedAt: FieldValue.serverTimestamp(),
});

console.log(`Cuentas de prueba creadas en ${projectId}.`);
console.log(`Estudiante: ${student.email} / ${password}`);
console.log(`Docente: ${teacher.email} / ${password}`);
