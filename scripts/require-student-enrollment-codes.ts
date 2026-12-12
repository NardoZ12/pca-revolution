import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { resolveFirebaseConfig } from '../src/lib/firebaseConfig.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function main() {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const selectedConfig = resolveFirebaseConfig(
    firebaseConfig,
    process.env.VITE_FIREBASE_CONFIG_JSON,
    process.env.VERCEL_ENV === 'preview',
  );
  if (!projectId || projectId !== selectedConfig.projectId) {
    throw new Error('El proyecto de Firebase Admin no coincide con Firebase Auth.');
  }

  const existing = getApps().find(app => app.name === 'pca-require-student-codes');
  if (existing && existing.options.projectId !== projectId) {
    throw new Error('La migración apunta a un proyecto de Firebase distinto.');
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
  const app = existing || initializeApp({ projectId, credential }, 'pca-require-student-codes');
  const firestore = getFirestore(app);
  const accesses = await firestore.collectionGroup('course_access').get();
  const activeStudentAccesses = accesses.docs.filter(access =>
    access.ref.path.split('/')[0] === 'students' &&
    access.ref.path.split('/').length === 4 &&
    access.get('active') === true
  );
  const invalidMarkers = activeStudentAccesses.filter(access =>
    (access.get('requiresManualCode') !== undefined &&
      typeof access.get('requiresManualCode') !== 'boolean') ||
    (access.get('manualCodeRedeemed') !== undefined &&
      typeof access.get('manualCodeRedeemed') !== 'boolean')
  );
  if (invalidMarkers.length) {
    throw new Error('Hay matrículas con marcadores de código inválidos; no se modificó ningún documento.');
  }

  const paypalAccesses = activeStudentAccesses.filter(access => {
    const source: unknown = access.get('source');
    return typeof source === 'string' && source.toLowerCase().includes('paypal');
  });
  const alreadyMarked = activeStudentAccesses.filter(access =>
    access.get('requiresManualCode') === true ||
    access.get('manualCodeRedeemed') === true
  );
  const paypalPaths = new Set(paypalAccesses.map(access => access.ref.path));
  const markedPaths = new Set(alreadyMarked.map(access => access.ref.path));
  const eligible = activeStudentAccesses.filter(access =>
    !paypalPaths.has(access.ref.path) && !markedPaths.has(access.ref.path)
  );
  const studentsToGate = new Set(eligible.map(access => access.ref.path.split('/')[1]));
  const apply = process.argv.includes('--apply');

  console.log(JSON.stringify({
    projectId,
    dryRun: !apply,
    mutationPlanned: apply,
    activeStudentAccesses: activeStudentAccesses.length,
    paypalAccessesPreserved: paypalAccesses.length,
    alreadyMarked: alreadyMarked.length,
    requiringCode: eligible.length,
    studentsToGate: studentsToGate.size,
  }, null, 2));
  if (!apply) return;
  if (studentsToGate.size !== 7) {
    throw new Error(`Se esperaban exactamente 7 estudiantes con acceso manual; el análisis encontró ${studentsToGate.size}. No se modificó ningún documento.`);
  }

  for (let offset = 0; offset < eligible.length; offset += 400) {
    const batch = firestore.batch();
    for (const access of eligible.slice(offset, offset + 400)) {
      batch.update(access.ref, {
        requiresManualCode: true,
        manualCodeRedeemed: false,
        manualCodeRequiredAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }

  console.log(JSON.stringify({
    projectId,
    dryRun: false,
    mutationPerformed: true,
    markedForCode: eligible.length,
    studentsGated: studentsToGate.size,
    paypalAccessesPreserved: paypalAccesses.length,
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'No se pudo migrar el acceso de estudiantes.');
  process.exitCode = 1;
});
