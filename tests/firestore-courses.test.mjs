import { strict as assert } from 'node:assert';
import { before, after, beforeEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('Estas pruebas requieren el emulador de Firestore; no se conectan a producción.');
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

function writeCourse(db, id, ownerUid, status, changes = {}) {
  const teacherCourse = {
    id,
    title: 'Curso de prueba',
    description: 'Descripción',
    price: 42.5,
    status,
    units: [{ title: 'Borrador privado' }],
    ...changes,
  };
  const batch = writeBatch(db);
  const publicCourse = status === 'published'
    ? {
        id,
        title: teacherCourse.title,
        description: teacherCourse.description,
        priceIndividual: teacherCourse.price,
        ownerUid,
        status,
        updatedAt: serverTimestamp(),
      }
    : { ownerUid, status, updatedAt: serverTimestamp() };
  batch.set(doc(db, 'courses', id), publicCourse);
  batch.set(doc(db, 'teacher_courses', id), {
    ownerUid,
    course: teacherCourse,
    updatedAt: serverTimestamp(),
  });
  return batch.commit();
}

test('el docente puede leer documentos inexistentes antes de crear un curso', async () => {
  const owner = environment.authenticatedContext('teacher-a').firestore();
  const publicRef = doc(owner, 'courses', 'new-course');
  const privateRef = doc(owner, 'teacher_courses', 'new-course');
  await assertSucceeds(runTransaction(owner, async transaction => {
    await transaction.get(publicRef);
    await transaction.get(privateRef);
    transaction.set(publicRef, { ownerUid: 'teacher-a', status: 'draft', updatedAt: serverTimestamp() });
    transaction.set(privateRef, {
      ownerUid: 'teacher-a',
      course: { id: 'new-course', status: 'draft' },
      updatedAt: serverTimestamp(),
    });
  }));
});

test('solo el propietario puede leer y editar el borrador', async () => {
  const owner = environment.authenticatedContext('teacher-a').firestore();
  const other = environment.authenticatedContext('teacher-b').firestore();
  const anonymous = environment.unauthenticatedContext().firestore();
  await assertSucceeds(writeCourse(owner, 'course-a', 'teacher-a', 'draft'));
  await assertSucceeds(getDoc(doc(owner, 'teacher_courses', 'course-a')));
  await assertFails(getDoc(doc(other, 'teacher_courses', 'course-a')));
  await assertFails(getDoc(doc(anonymous, 'teacher_courses', 'course-a')));
  await assertFails(getDoc(doc(anonymous, 'courses', 'course-a')));
  await assertFails(getDocs(collection(anonymous, 'courses')));
  await assertSucceeds(getDocs(query(
    collection(anonymous, 'courses'),
    where('status', '==', 'published'),
  )));
  await assertFails(writeCourse(other, 'course-a', 'teacher-b', 'published'));
  await assertFails(setDoc(doc(owner, 'courses', 'course-a'), {
    ownerUid: 'teacher-a',
    status: 'draft',
    title: 'No debe ser público',
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(anonymous, 'courses', 'course-b'), {
    ownerUid: 'teacher-a',
    status: 'draft',
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(getDocs(query(collection(owner, 'teacher_courses'), where('ownerUid', '==', 'teacher-a'))));
  await assertFails(getDocs(collection(owner, 'teacher_courses')));
});

test('el catálogo puede consultar estados sin publicar solo como tombstones mínimos', async () => {
  const anonymous = environment.unauthenticatedContext().firestore();
  await environment.withSecurityRulesDisabled(async context => {
    for (const [id, status] of [
      ['course-published', 'published'],
      ['course-draft', 'draft'],
      ['course-review', 'under_review'],
      ['course-deleted', 'deleted'],
    ]) {
      await setDoc(doc(context.firestore(), 'courses', id), {
        ownerUid: 'teacher-a',
        status,
        ...(status === 'published' ? { title: 'Visible', description: 'Curso público' } : {}),
      });
    }
  });

  const courses = await assertSucceeds(getDocs(query(
    collection(anonymous, 'courses'),
    where('status', 'in', ['published', 'draft', 'under_review', 'deleted']),
  )));

  assert.equal(courses.size, 4);
  for (const course of courses.docs.filter(item => item.id !== 'course-published')) {
    assert.deepEqual(Object.keys(course.data()).sort(), ['ownerUid', 'status']);
  }
});

test('publicación y eliminación requieren escrituras coherentes y atómicas', async () => {
  const owner = environment.authenticatedContext('teacher-a').firestore();
  const anonymous = environment.unauthenticatedContext().firestore();
  await assertSucceeds(writeCourse(owner, 'course-a', 'teacher-a', 'draft'));
  await assertSucceeds(writeCourse(owner, 'course-a', 'teacher-a', 'published'));
  await assertSucceeds(getDoc(doc(anonymous, 'courses', 'course-a')));

  await assertFails(setDoc(doc(owner, 'courses', 'course-a'), {
    id: 'course-a',
    ownerUid: 'teacher-a',
    title: 'Curso de prueba',
    description: 'Descripción',
    priceIndividual: 1,
    status: 'published',
    updatedAt: serverTimestamp(),
  }));
  const batch = writeBatch(owner);
  batch.set(doc(owner, 'courses', 'course-a'), {
    ownerUid: 'teacher-a',
    status: 'deleted',
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(owner, 'teacher_courses', 'course-a'));
  await assertSucceeds(batch.commit());
  await assertFails(getDoc(doc(anonymous, 'courses', 'course-a')));
  await assertFails(getDoc(doc(anonymous, 'teacher_courses', 'course-a')));
});

test('los cursos oficiales antiguos requieren asignación y correo verificado', async () => {
  const owner = environment.authenticatedContext('teacher-a', { email_verified: true }).firestore();
  const unverifiedOwner = environment.authenticatedContext('teacher-a', { email_verified: false }).firestore();
  const other = environment.authenticatedContext('teacher-b').firestore();
  const id = 'ingles-bilingue-caribe';
  await assertFails(writeCourse(owner, id, 'teacher-a', 'published'));
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'courses', id), { title: 'Curso oficial anterior' });
    await setDoc(doc(context.firestore(), 'course_owner_assignments', id), { ownerUid: 'teacher-a' });
  });
  await assertFails(getDoc(doc(owner, 'course_owner_assignments', id)));
  await assertFails(writeCourse(unverifiedOwner, id, 'teacher-a', 'published'));
  await assertFails(writeCourse(other, id, 'teacher-b', 'published'));
  await assertSucceeds(writeCourse(owner, id, 'teacher-a', 'published'));
  await assertFails(setDoc(doc(other, 'course_owner_assignments', id), { ownerUid: 'teacher-b' }));
});

test('las reglas aisladas rechazan el acceso a otras colecciones', async () => {
  const db = environment.authenticatedContext('teacher-a').firestore();
  await assertFails(getDoc(doc(db, 'students', 'student-a')));
  await assertFails(setDoc(doc(db, 'tasks', 'task-a'), { title: 'No permitido' }));
});

test('las colecciones académicas respetan matrícula, propietario y rol', async () => {
  const teacher = environment.authenticatedContext('teacher-a', { email_verified: true }).firestore();
  const student = environment.authenticatedContext('student-a', { email_verified: true }).firestore();
  const otherStudent = environment.authenticatedContext('student-b').firestore();
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'courses', 'course-a'), {
      id: 'course-a', title: 'Curso', description: 'Descripción',
      priceIndividual: 42, ownerUid: 'teacher-a', status: 'published',
    });
    await setDoc(doc(db, 'teacher_courses', 'course-a'), {
      ownerUid: 'teacher-a', course: { id: 'course-a', status: 'published' },
    });
    await setDoc(doc(db, 'students', 'student-a', 'course_access', 'course-a'), { active: true });
  });

  const task = {
    id: 'task-a', courseId: 'course-a', courseTitle: 'Curso', title: 'Tarea',
    description: 'Descripción', dueDate: '2026-07-01', points: 100,
    teacherId: 'teacher-a', teacherName: 'Docente', createdAt: 'Hoy',
    createdAtIso: '2026-06-01T10:00:00.000Z', updatedAt: serverTimestamp(),
  };
  await assertSucceeds(setDoc(doc(teacher, 'tasks', task.id), task));
  await assertSucceeds(getDocs(query(collection(student, 'tasks'), where('courseId', '==', 'course-a'))));
  await assertFails(getDocs(query(collection(otherStudent, 'tasks'), where('courseId', '==', 'course-a'))));
  await assertFails(setDoc(doc(student, 'tasks', 'student-task'), task));

  const submission = {
    id: 'submission-a', studentId: 'student-a', studentName: 'Estudiante',
    courseId: 'course-a', courseTitle: 'Curso', topicId: task.id, topicTitle: 'Tarea',
    submittedAt: 'Hoy', status: 'pending', submissionText: 'Respuesta',
    createdAtIso: '2026-06-01T10:00:00.000Z', updatedAt: serverTimestamp(),
  };
  await assertSucceeds(setDoc(doc(student, 'submissions', submission.id), submission));
  await assertSucceeds(getDocs(query(collection(teacher, 'submissions'), where('courseId', '==', 'course-a'))));
  await assertFails(getDocs(query(collection(otherStudent, 'submissions'), where('studentId', '==', 'student-a'))));
  await assertFails(updateDoc(doc(student, 'submissions', submission.id), { grade: 100 }));
  await assertSucceeds(updateDoc(doc(teacher, 'submissions', submission.id), {
    grade: 95, teacherFeedback: 'Buen trabajo', gradedAt: 'Hoy',
    status: 'graded', updatedAt: serverTimestamp(),
  }));

  const justification = {
    id: 'justification-a', studentId: 'student-a', studentName: 'Estudiante',
    courseId: 'course-a', courseTitle: 'Curso', classDate: '2026-06-01',
    reason: 'Motivo justificado', status: 'pending', submittedAt: 'Hoy',
    createdAtIso: '2026-06-01T10:00:00.000Z', updatedAt: serverTimestamp(),
  };
  await assertSucceeds(setDoc(doc(student, 'justifications', justification.id), justification));
  await assertSucceeds(updateDoc(doc(teacher, 'justifications', justification.id), {
    status: 'approved', teacherNotes: 'Aceptado', reviewedAt: 'Hoy',
    updatedAt: serverTimestamp(),
  }));

  const announcement = {
    id: 'announcement-a', courseId: 'course-a', courseTitle: 'Curso',
    title: 'Aviso', content: 'Contenido', createdAt: 'Hoy',
    createdAtIso: '2026-06-01T10:00:00.000Z', updatedAt: serverTimestamp(),
    priority: 'normal', viewsCount: 1,
  };
  await assertSucceeds(setDoc(doc(teacher, 'announcements', announcement.id), announcement));
  await assertSucceeds(getDocs(query(collection(student, 'announcements'), where('courseId', '==', 'course-a'))));
  await assertFails(setDoc(doc(student, 'payments', 'payment-a'), { amount: 10 }));
});

test('el currículo publicado solo es legible por el docente y estudiantes matriculados y excluye claves de quiz', async () => {
  const teacher = environment.authenticatedContext('teacher-a', { email_verified: true }).firestore();
  const student = environment.authenticatedContext('student-a').firestore();
  const otherStudent = environment.authenticatedContext('student-b').firestore();
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'courses', 'course-a'), {
      id: 'course-a', title: 'Curso', instructor: 'Docente',
      status: 'published', ownerUid: 'teacher-a',
    });
    await setDoc(doc(db, 'teacher_courses', 'course-a'), {
      ownerUid: 'teacher-a', course: { id: 'course-a', status: 'published' },
    });
    await setDoc(doc(db, 'students', 'student-a', 'course_access', 'course-a'), { active: true });
  });

  const batch = writeBatch(teacher);
  batch.set(doc(teacher, 'course_curricula', 'course-a'), {
    courseId: 'course-a', ownerUid: 'teacher-a', activeRevision: 'revision-a',
    courseTitle: 'Curso', instructorLead: 'Docente', updatedAt: serverTimestamp(),
  });
  batch.set(doc(teacher, 'course_curricula', 'course-a', 'revisions', 'revision-a', 'units', 'unit-a'), {
    id: 'unit-a', title: 'Unidad', description: 'Descripción', order: 0,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(teacher, 'course_curricula', 'course-a', 'revisions', 'revision-a', 'topics', 'topic-a'), {
    id: 'topic-a', unitId: 'unit-a', title: 'Lección', durationMinutes: 20,
    videoUrl: '', slidesUrl: '', slidesCount: 0, pdfUrl: '',
    hasQuiz: true, hasPractice: true, practiceInstructions: 'Entrega una práctica.',
    practiceRubric: 'Claridad', updatedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());

  await assertSucceeds(getDoc(doc(student, 'course_curricula', 'course-a')));
  const topics = await assertSucceeds(getDocs(collection(
    student, 'course_curricula', 'course-a', 'revisions', 'revision-a', 'topics',
  )));
  assert.equal(topics.size, 1);
  assert.deepEqual(Object.keys(topics.docs[0].data()).sort(), [
    'durationMinutes', 'hasPractice', 'hasQuiz', 'id', 'pdfUrl', 'practiceInstructions',
    'practiceRubric', 'slidesCount', 'slidesUrl', 'title', 'unitId', 'updatedAt', 'videoUrl',
  ]);
  await assertFails(getDoc(doc(otherStudent, 'course_curricula', 'course-a')));
  await assertFails(getDoc(doc(student, 'teacher_courses', 'course-a')));
  await assertFails(setDoc(doc(teacher, 'course_curricula', 'course-a', 'revisions', 'revision-a', 'topics', 'unsafe'), {
    id: 'unsafe', unitId: 'unit-a', title: 'Quiz', durationMinutes: 5,
    videoUrl: '', slidesUrl: '', slidesCount: 0, pdfUrl: '',
    hasQuiz: true, hasPractice: false, practiceInstructions: '', practiceRubric: '',
    correctAnswer: 1, updatedAt: serverTimestamp(),
  }));
});

test('el estudiante solo puede leer su propio perfil y editar sus datos personales', async () => {
  const student = environment.authenticatedContext('student-a').firestore();
  const other = environment.authenticatedContext('student-b').firestore();
  const teacher = environment.authenticatedContext('teacher-a').firestore();
  const anonymous = environment.unauthenticatedContext().firestore();
  const ref = doc(student, 'students', 'student-a');
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', 'student-a'), {
      uid: 'student-a', email: 'student@example.test', role: 'student',
      enrolledCourses: ['course-a'], averageGrade: 80, attendanceRate: 90,
      displayName: 'Estudiante',
    });
  });
  await assertSucceeds(getDoc(ref));
  await assertFails(getDoc(doc(other, 'students', 'student-a')));
  await assertFails(getDoc(doc(teacher, 'students', 'student-a')));
  await assertFails(getDoc(doc(anonymous, 'students', 'student-a')));
  await assertFails(getDocs(collection(student, 'students')));
  await assertSucceeds(updateDoc(ref, {
    displayName: 'Nombre actualizado', avatarUrl: 'data:image/png;base64,abc',
    phone: '123', updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(other, 'students', 'student-a'), {
    displayName: 'Otro usuario', updatedAt: serverTimestamp(),
  }));
  for (const change of [
    { enrolledCourses: ['course-a', 'course-b'] }, { role: 'admin' },
    { email: 'other@example.test' }, { averageGrade: 100 }, { attendanceRate: 100 },
    { displayName: 123 },
  ]) {
    await assertFails(updateDoc(ref, { ...change, updatedAt: serverTimestamp() }));
  }
  await assertFails(updateDoc(ref, { displayName: 'Sin marca de tiempo válida', updatedAt: new Date(0) }));
  await assertFails(deleteDoc(ref));
  await assertFails(setDoc(doc(other, 'students', 'student-b'), { uid: 'student-b' }));
});

test('el estudiante puede crear su perfil de registro sin asignarse cursos', async () => {
  const student = environment.authenticatedContext('student-new', {
    email: 'new@example.test',
    email_verified: false,
  }).firestore();
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'courses', 'course-a'), {
      id: 'course-a',
      title: 'Curso publicado',
      status: 'published',
    });
  });

  await assertSucceeds(setDoc(doc(student, 'students', 'student-new'), {
    uid: 'student-new',
    email: 'new@example.test',
    role: 'student',
    displayName: 'Estudiante Nuevo',
    enrolledCourses: [],
    pendingCourseId: 'course-a',
    updatedAt: serverTimestamp(),
  }));
  const selfEnrollingStudent = environment.authenticatedContext('student-self-enroll', {
    email: 'new@example.test',
    email_verified: false,
  }).firestore();
  await assertFails(setDoc(doc(selfEnrollingStudent, 'students', 'student-self-enroll'), {
    uid: 'student-self-enroll',
    email: 'new@example.test',
    role: 'student',
    displayName: 'Estudiante Nuevo',
    enrolledCourses: ['course-a'],
    pendingCourseId: 'course-a',
    updatedAt: serverTimestamp(),
  }));
});

test('un docente pendiente puede crear exactamente su perfil propio', async () => {
  const teacher = environment.authenticatedContext('teacher-a', {
    email: 'nardo2736@gmail.com',
    email_verified: false,
  }).firestore();
  await assertSucceeds(setDoc(doc(teacher, 'teachers', 'nardo2736_gmail_com'), {
    uid: 'teacher-a',
    email: 'nardo2736@gmail.com',
    displayName: 'Prof. Nardo Zorrilla',
    specialty: 'Idiomas & Hotelería',
    bio: 'Docente profesional especialista en Idiomas & Hotelería.',
    avatarUrl: '',
    phone: '+1 (829) 555-0199',
    payoutMethod: 'bank_transfer',
    isVerified: false,
    role: 'teacher',
    activeCoursesCount: 0,
    totalStudents: 0,
    rating: 5,
    updatedAt: serverTimestamp(),
  }));
});

test('solo la cuenta de prueba puede crear matrículas manuales de prueba', async () => {
  const testStudent = environment.authenticatedContext('student-test', {
    email: 'puntacanaacademy.info@gmail.com',
  }).firestore();
  const otherStudent = environment.authenticatedContext('student-other', {
    email: 'other@example.test',
  }).firestore();
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'courses', 'course-test'), {
      status: 'published',
      ownerUid: 'teacher-a',
    });
  });
  await assertSucceeds(setDoc(
    doc(testStudent, 'students', 'student-test', 'course_access', 'course-test'),
    {
      active: true,
      source: 'manual_test',
      updatedAt: serverTimestamp(),
      updatedBy: 'student-test',
    },
  ));
  await assertFails(setDoc(
    doc(otherStudent, 'students', 'student-other', 'course_access', 'course-test'),
    {
      active: true,
      source: 'manual_test',
      updatedAt: serverTimestamp(),
      updatedBy: 'student-other',
    },
  ));
  await assertFails(setDoc(
    doc(testStudent, 'students', 'student-test', 'course_access', 'course-test'),
    {
      active: true,
      source: 'payment',
      updatedAt: serverTimestamp(),
      updatedBy: 'student-test',
    },
  ));
});

test('solo el estudiante puede consultar sus matrículas y ningún cliente puede modificarlas', async () => {
  const student = environment.authenticatedContext('student-a').firestore();
  const other = environment.authenticatedContext('student-b').firestore();
  const anonymous = environment.unauthenticatedContext().firestore();
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), { active: true });
    await setDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-b'), { active: false });
  });
  const access = doc(student, 'students', 'student-a', 'course_access', 'course-a');
  await assertSucceeds(getDoc(access));
  await assertSucceeds(getDocs(collection(student, 'students', 'student-a', 'course_access')));
  await assertFails(getDoc(doc(other, 'students', 'student-a', 'course_access', 'course-a')));
  await assertFails(getDocs(collection(other, 'students', 'student-a', 'course_access')));
  await assertFails(getDoc(doc(anonymous, 'students', 'student-a', 'course_access', 'course-a')));
  await assertFails(setDoc(doc(student, 'students', 'student-a', 'course_access', 'course-c'), { active: true }));
  await assertFails(updateDoc(doc(student, 'students', 'student-a', 'course_access', 'course-b'), { active: true }));
  await assertFails(deleteDoc(access));
  await assertFails(setDoc(doc(other, 'students', 'student-a', 'course_access', 'course-a'), { active: true }));
});

test('solo alumnos matriculados y propietario pueden consultar el aula; solo el propietario la controla', async () => {
  const teacher = environment.authenticatedContext('teacher-a').firestore();
  const otherTeacher = environment.authenticatedContext('teacher-b').firestore();
  const student = environment.authenticatedContext('student-a').firestore();
  const otherStudent = environment.authenticatedContext('student-b').firestore();
  const guest = environment.unauthenticatedContext().firestore();
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'courses', 'course-a'), { status: 'published', ownerUid: 'teacher-a' });
    await setDoc(doc(db, 'teacher_courses', 'course-a'), { ownerUid: 'teacher-a' });
    await setDoc(doc(db, 'students', 'student-a', 'course_access', 'course-a'), { active: true });
  });
  const session = db => doc(db, 'classroom_sessions', 'live_course-a');
  await assertSucceeds(getDoc(session(student)));
  await assertSucceeds(getDoc(session(teacher)));
  await assertFails(getDoc(session(otherStudent)));
  await assertFails(getDoc(session(guest)));
  const start = {
    courseId: 'course-a', courseTitle: 'Curso', topicTitle: 'Tema', teacherName: 'Docente',
    isLive: true, startedAt: '09:00', endedAt: null, updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(session(student), start));
  await assertFails(setDoc(session(otherTeacher), start));
  await assertSucceeds(setDoc(session(teacher), start));
  await assertSucceeds(getDoc(session(student)));
  await assertFails(updateDoc(session(student), { isLive: false, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(session(teacher), { courseId: 'course-b', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(session(student), { chatMessages: [], updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(session(teacher), {
    isLive: false, endedAt: '10:00', updatedAt: serverTimestamp(),
  }));
  await assertFails(deleteDoc(session(teacher)));
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), {
      expiresAt: Timestamp.fromMillis(Date.now() + 60000),
    });
  });
  await assertSucceeds(getDocFromServer(session(student)));
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), {
      expiresAt: Timestamp.fromMillis(Date.now() - 1000),
    });
  });
  const freshStudent = environment.authenticatedContext('student-a').firestore();
  await assertFails(getDocFromServer(session(freshStudent)));
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), { active: false });
  });
  const revokedStudent = environment.authenticatedContext('student-a').firestore();
  await assertFails(getDocFromServer(session(revokedStudent)));
});

test('la asignación oficial del aula requiere correo verificado y no tolera propietarios contradictorios', async () => {
  const verified = environment.authenticatedContext('teacher-a', { email_verified: true }).firestore();
  const unverified = environment.authenticatedContext('teacher-a', { email_verified: false }).firestore();
  const session = db => doc(db, 'classroom_sessions', 'live_course-a');
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'course_owner_assignments', 'course-a'), { ownerUid: 'teacher-a' });
    await setDoc(doc(db, 'courses', 'course-a'), { status: 'published' });
  });
  await assertSucceeds(getDoc(session(verified)));
  await assertFails(getDoc(session(unverified)));
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'courses', 'course-a'), { ownerUid: 'teacher-b' });
  });
  await assertFails(getDoc(session(verified)));
});

test('el chat solo admite mensajes nuevos del participante autenticado y autorizado', async () => {
  const teacher = environment.authenticatedContext('teacher-a').firestore();
  const student = environment.authenticatedContext('student-a').firestore();
  const other = environment.authenticatedContext('student-b').firestore();
  const guest = environment.unauthenticatedContext().firestore();
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'courses', 'course-a'), { status: 'published', ownerUid: 'teacher-a' });
    await setDoc(doc(db, 'teacher_courses', 'course-a'), { ownerUid: 'teacher-a' });
    await setDoc(doc(db, 'students', 'student-a', 'course_access', 'course-a'), { active: true });
    await setDoc(doc(db, 'classroom_sessions', 'live_course-a'), {
      courseId: 'course-a', courseTitle: 'Curso', topicTitle: 'Tema', teacherName: 'Docente',
      isLive: true, chatMessages: [],
    });
  });
  const session = db => doc(db, 'classroom_sessions', 'live_course-a');
  const message = {
    id: 'm1', sender: 'Alumno', senderUid: 'student-a', role: 'student', text: 'Hola', time: '10:00',
  };
  const append = (db, value) => updateDoc(session(db), {
    chatMessages: arrayUnion(value), updatedAt: serverTimestamp(),
  });
  await assertFails(append(other, { ...message, senderUid: 'student-b' }));
  await assertFails(append(guest, message));
  await assertFails(append(student, { ...message, senderUid: 'teacher-a' }));
  await assertFails(append(student, { ...message, role: 'teacher' }));
  await assertFails(append(student, { ...message, text: 'x'.repeat(2001) }));
  await assertFails(append(student, { ...message, extra: true }));
  await assertSucceeds(append(student, message));
  const reply = { ...message, id: 'm2', senderUid: 'teacher-a', sender: 'Docente', role: 'teacher' };
  await assertSucceeds(append(teacher, reply));
  await assertFails(updateDoc(session(student), {
    chatMessages: [{ ...message, text: 'Modificado' }, reply], updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(session(teacher), {
    chatMessages: [reply], updatedAt: serverTimestamp(),
  }));
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'students', 'student-a', 'course_access', 'course-a'), { active: false });
  });
  await assertFails(append(student, { ...message, id: 'm3' }));
  await assertSucceeds(updateDoc(session(teacher), {
    isLive: false, endedAt: '11:00', updatedAt: serverTimestamp(),
  }));
  await assertFails(append(teacher, { ...reply, id: 'm4' }));
});
