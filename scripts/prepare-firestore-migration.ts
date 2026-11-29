import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

function isLocal(value: string | undefined): boolean {
  return /^(localhost|127\.0\.0\.1):\d+$/.test(value || '');
}

async function main() {
  if (process.env.NODE_ENV === 'production' ||
      !process.env.FIREBASE_ADMIN_PROJECT_ID?.startsWith('demo-') ||
      !isLocal(process.env.FIREBASE_AUTH_EMULATOR_HOST) ||
      !isLocal(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error('La auditoría de migración solo puede ejecutarse contra emuladores demo locales.');
  }
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const app = getApps().find(candidate => candidate.name === 'pca-migration-audit') ||
    initializeApp({ projectId }, 'pca-migration-audit');
  const firestore = getFirestore(app);

  const [courses, teacherCourses, profiles, accessGroups] = await Promise.all([
    firestore.collection('courses').get(),
    firestore.collection('teacher_courses').get(),
    firestore.collection('teachers').get(),
    firestore.collectionGroup('course_access').get(),
  ]);

  const coursesMissingOwner: string[] = [];
  for (const item of courses.docs) {
    if (!item.get('ownerUid') && item.get('status') !== 'draft') {
      coursesMissingOwner.push(item.id);
    }
  }
  const teacherProfilesPending = profiles.docs
    .filter(item => item.get('isVerified') !== true)
    .map(item => item.id);
  const accessInvalid: string[] = [];
  for (const item of accessGroups.docs) {
    if (typeof item.get('active') !== 'boolean') {
      accessInvalid.push(item.ref.path);
    }
  }

  console.log(JSON.stringify({
    dryRun: true,
    mutationPerformed: false,
    totals: {
      courses: courses.size,
      teacherCourses: teacherCourses.size,
      teacherProfiles: profiles.size,
      courseAccess: accessGroups.size,
    },
    issues: {
      coursesMissingOwner,
      teacherProfilesPending,
      accessInvalid,
    },
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'No se pudo preparar la migración.');
  process.exitCode = 1;
});
