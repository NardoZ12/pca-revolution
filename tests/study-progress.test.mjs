import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { emptyStudyProgress, parseStudyProgress, saveStudyProgress } from '../src/lib/studyProgress.ts';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('Estas pruebas requieren el emulador de Firestore.');
}

let environment;
const projectId = 'demo-pca-course-security';

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
  });
});
beforeEach(async () => environment.clearFirestore());
after(async () => environment?.cleanup());

async function grantAccess(uid, courseKey) {
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', uid, 'course_access', courseKey), { active: true });
  });
}

test('el progreso requiere una matrícula temporal sin vencer', async () => {
  const db = environment.authenticatedContext('student-a').firestore();
  const setExpiry = async expiresAt => environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), { active: true, expiresAt });
  });
  await setExpiry(Timestamp.fromMillis(Date.now() + 60000));
  await saveStudyProgress(db, 'student-a', 'course-a', emptyStudyProgress('topic-1'));
  await setExpiry(Timestamp.fromMillis(Date.now() - 1000));
  await assertFails(getDoc(doc(db, 'students', 'student-a', 'study_progress', 'course-a')));
  await assertFails(saveStudyProgress(db, 'student-a', 'course-a', emptyStudyProgress('topic-1')));
  await setExpiry(null);
  await assertFails(getDoc(doc(db, 'students', 'student-a', 'study_progress', 'course-a')));
});

test('bloquea matrículas existentes hasta canjear código y mantiene acceso de PayPal', async () => {
  const db = environment.authenticatedContext('student-a').firestore();
  const progress = doc(db, 'students', 'student-a', 'study_progress', 'course-a');
  await environment.withSecurityRulesDisabled(async context => {
    const adminDb = context.firestore();
    await setDoc(doc(adminDb, 'students', 'student-a', 'course_access', 'course-a'), {
      active: true,
      requiresManualCode: true,
      manualCodeRedeemed: false,
    });
  });
  await assertFails(getDoc(progress));
  await assertFails(saveStudyProgress(db, 'student-a', 'course-a', emptyStudyProgress('topic-1')));

  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), {
      active: true,
      requiresManualCode: true,
      manualCodeRedeemed: true,
    });
  });
  await saveStudyProgress(db, 'student-a', 'course-a', emptyStudyProgress('topic-1'));

  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), {
      active: true,
      source: 'sandbox_paypal',
    });
  });
  await saveStudyProgress(db, 'student-a', 'course-a', emptyStudyProgress('topic-1'));
});

test('importa progreso anterior sin sobrescribir avances de otro dispositivo', async () => {
  const db = environment.authenticatedContext('student-a').firestore();
  await grantAccess('student-a', 'course-a');
  const firstDevice = emptyStudyProgress('topic-1');
  await saveStudyProgress(db, 'student-a', 'course-a', firstDevice, {
    practice: { topicId: 'topic-1', text: 'Respuesta guardada en la nube' },
  });

  const olderDevice = {
    ...emptyStudyProgress('topic-1'),
    completed: ['topic-0'],
    practicesSubmitted: { 'topic-1': true },
    practicesText: { 'topic-1': 'Respuesta antigua' },
  };
  const merged = await saveStudyProgress(db, 'student-a', 'course-a', olderDevice, {
    quiz: { topicId: 'topic-1', score: 80 },
    completion: { topicId: 'topic-1', passingScore: 70, nextTopicId: 'topic-2' },
  });
  assert.deepEqual(merged.completed, ['topic-0', 'topic-1']);
  assert.deepEqual(merged.unlocked, ['topic-1', 'topic-2']);
  assert.equal(merged.practicesText['topic-1'], 'Respuesta guardada en la nube');

  const saved = await getDoc(doc(db, 'students', 'student-a', 'study_progress', 'course-a'));
  assert.deepEqual(parseStudyProgress(saved.data()), merged);
  const edited = await saveStudyProgress(db, 'student-a', 'course-a', merged, {
    practice: { topicId: 'topic-1', text: 'Respuesta editada' },
  });
  assert.equal(edited.practicesText['topic-1'], 'Respuesta editada');
});

test('combina cambios simultáneos de temas distintos', async () => {
  await grantAccess('student-a', 'course-a');
  const first = environment.authenticatedContext('student-a').firestore();
  const second = environment.authenticatedContext('student-a').firestore();
  const empty = emptyStudyProgress('topic-1');
  await Promise.all([
    saveStudyProgress(first, 'student-a', 'course-a', empty, { quiz: { topicId: 'topic-1', score: 90 } }),
    saveStudyProgress(second, 'student-a', 'course-a', empty, { practice: { topicId: 'topic-2', text: 'Trabajo' } }),
  ]);
  const saved = await getDoc(doc(first, 'students', 'student-a', 'study_progress', 'course-a'));
  const progress = parseStudyProgress(saved.data());
  assert.equal(progress.quizScores['topic-1'], 90);
  assert.equal(progress.practicesText['topic-2'], 'Trabajo');
});

test('completa el tema si quiz y práctica llegan simultáneamente', async () => {
  await grantAccess('student-a', 'course-a');
  const first = environment.authenticatedContext('student-a').firestore();
  const second = environment.authenticatedContext('student-a').firestore();
  const empty = emptyStudyProgress('topic-1');
  const completion = { topicId: 'topic-1', passingScore: 70, nextTopicId: 'topic-2' };
  await Promise.all([
    saveStudyProgress(first, 'student-a', 'course-a', empty, {
      quiz: { topicId: 'topic-1', score: 80 }, completion,
    }),
    saveStudyProgress(second, 'student-a', 'course-a', empty, {
      practice: { topicId: 'topic-1', text: 'Trabajo' }, completion,
    }),
  ]);
  const saved = await getDoc(doc(first, 'students', 'student-a', 'study_progress', 'course-a'));
  const progress = parseStudyProgress(saved.data());
  assert.deepEqual(progress.completed, ['topic-1']);
  assert.ok(progress.unlocked.includes('topic-2'));
});

test('una matrícula verificada del catálogo también autoriza su plan anterior', async () => {
  const db = environment.authenticatedContext('student-a').firestore();
  await grantAccess('student-a', 'ingles-bilingue-caribe');
  await saveStudyProgress(db, 'student-a', 'ingles-bilingue-hoteleria', emptyStudyProgress('topic-1'));
  await assertFails(saveStudyProgress(db, 'student-a', 'full-stack-web-dev', emptyStudyProgress('topic-1')));
  await grantAccess('student-a', 'programacion-web-fullstack');
  await saveStudyProgress(db, 'student-a', 'full-stack-web-dev', emptyStudyProgress('topic-1'));
});

test('solo el estudiante con acceso autorizado puede consultar y escribir su progreso', async () => {
  const owner = environment.authenticatedContext('student-a').firestore();
  const other = environment.authenticatedContext('student-b').firestore();
  const guest = environment.unauthenticatedContext().firestore();
  const local = emptyStudyProgress('topic-1');
  await assertFails(saveStudyProgress(owner, 'student-a', 'course-a', local, {
    practice: { topicId: 'topic-1', text: 'No guardada' },
  }));
  assert.deepEqual(local, emptyStudyProgress('topic-1'));
  await grantAccess('student-a', 'course-a');
  await saveStudyProgress(owner, 'student-a', 'course-a', local);
  await assertFails(getDoc(doc(other, 'students', 'student-a', 'study_progress', 'course-a')));
  await assertFails(getDoc(doc(guest, 'students', 'student-a', 'study_progress', 'course-a')));
  await assertFails(saveStudyProgress(other, 'student-a', 'course-a', local));
  await assertFails(deleteDoc(doc(owner, 'students', 'student-a', 'study_progress', 'course-a')));
  await assertFails(setDoc(doc(owner, 'students', 'student-a', 'course_access', 'course-b'), { active: true }));
  await assertFails(setDoc(doc(owner, 'students', 'student-a', 'study_progress', 'course-a'), {
    ...local, courseKey: 'course-a', updatedAt: serverTimestamp(), officialGrade: 100,
  }));
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), { active: false });
  });
  await assertFails(getDoc(doc(owner, 'students', 'student-a', 'study_progress', 'course-a')));
  await assertFails(saveStudyProgress(owner, 'student-a', 'course-a', local, {
    quiz: { topicId: 'topic-1', score: 100 },
  }));
  await environment.withSecurityRulesDisabled(async context => {
    const stored = await getDoc(doc(context.firestore(), 'students', 'student-a', 'study_progress', 'course-a'));
    assert.deepEqual(parseStudyProgress(stored.data()), local);
  });
});

test('rechaza datos dañados sin reemplazarlos por progreso vacío', () => {
  assert.throws(() => parseStudyProgress({
    ...emptyStudyProgress('topic-1'),
    quizScores: { 'topic-1': 110 },
  }));
});
