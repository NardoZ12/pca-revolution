import { collection, doc, onSnapshot } from 'firebase/firestore';
import type { TeacherCourse } from '../types/instructor.ts';
import { db } from './firebase.ts';

export interface PublishedCourseUnit {
  id: string;
  title: string;
  description: string;
  order: number;
}

export interface PublishedCourseTopic {
  id: string;
  unitId: string;
  title: string;
  durationMinutes: number;
  videoUrl: string;
  slidesUrl: string;
  slidesCount: number;
  pdfUrl: string;
  hasQuiz: boolean;
  hasPractice: boolean;
  practiceInstructions: string;
  practiceRubric: string;
}

export interface PublishedCourseCurriculum {
  courseId: string;
  courseTitle: string;
  instructorLead: string;
  revision: string;
  units: PublishedCourseUnit[];
  topics: PublishedCourseTopic[];
}

interface PublishedCourseCurriculumIndex {
  courseId: string;
  courseTitle: string;
  instructorLead: string;
  activeRevision: string;
}

function assertCurriculumId(value: string, label: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value)) {
    throw new Error(`El identificador de ${label} no es válido para publicar el temario.`);
  }
}

function safeResourceUrl(value: string | undefined, label: string): string {
  const url = value?.trim() || '';
  if (!url) return '';
  if (url.length > 2000 || !/^https?:\/\//i.test(url)) {
    throw new Error(`El enlace de ${label} debe ser una URL HTTP o HTTPS válida.`);
  }
  return url;
}

export function buildPublishedCourseCurriculum(course: TeacherCourse, instructorLead = ''): {
  index: PublishedCourseCurriculumIndex;
  units: PublishedCourseUnit[];
  topics: PublishedCourseTopic[];
} {
  const courseId = course.id;
  assertCurriculumId(courseId, 'curso');
  if (!Array.isArray(course.units)) {
    throw new Error('Agrega las unidades del curso antes de publicarlo.');
  }

  const unitIds = new Set<string>();
  const topicIds = new Set<string>();
  const units: PublishedCourseUnit[] = [];
  const topics: PublishedCourseTopic[] = [];

  course.units.forEach((unit, order) => {
    assertCurriculumId(unit.id, 'unidad');
    if (!unit.title.trim()) throw new Error('Cada unidad debe tener un título.');
    if (unitIds.has(unit.id)) throw new Error('Hay unidades con identificadores repetidos.');
    unitIds.add(unit.id);
    units.push({
      id: unit.id,
      title: unit.title.trim().slice(0, 300),
      description: (unit.description || '').trim().slice(0, 2000),
      order,
    });

    unit.topics.forEach(topic => {
      assertCurriculumId(topic.id, 'lección');
      if (!topic.title.trim()) throw new Error('Cada lección debe tener un título.');
      if (topicIds.has(topic.id)) throw new Error('Hay lecciones con identificadores repetidos.');
      topicIds.add(topic.id);
      topics.push({
        id: topic.id,
        unitId: unit.id,
        title: topic.title.trim().slice(0, 300),
        durationMinutes: Number.isFinite(topic.durationMinutes)
          ? Math.max(0, Math.min(1440, topic.durationMinutes))
          : 0,
        videoUrl: safeResourceUrl(topic.videoUrl, 'video'),
        slidesUrl: safeResourceUrl(topic.slidesUrl, 'diapositivas'),
        slidesCount: Number.isFinite(topic.slidesCount)
          ? Math.max(0, Math.min(1000, topic.slidesCount!))
          : 0,
        pdfUrl: safeResourceUrl(topic.pdfUrl, 'PDF'),
        hasQuiz: topic.hasQuiz === true,
        hasPractice: topic.hasPractice === true,
        practiceInstructions: (topic.practiceInstructions || '').trim().slice(0, 4000),
        practiceRubric: (topic.practiceRubric || '').trim().slice(0, 4000),
      });
    });
  });

  if (units.length === 0 || topics.length === 0) {
    throw new Error('Agrega al menos una unidad y una lección antes de publicar el curso.');
  }
  if (units.length + topics.length > 450) {
    throw new Error('Este curso supera el límite seguro de unidades y lecciones para publicarse.');
  }

  return {
    index: {
      courseId,
      courseTitle: course.title.trim().slice(0, 300),
      instructorLead: instructorLead.trim().slice(0, 100),
      activeRevision: crypto.randomUUID(),
    },
    units,
    topics,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPublishedUnit(value: unknown): value is PublishedCourseUnit {
  return isRecord(value) && typeof value.id === 'string' &&
    typeof value.title === 'string' && typeof value.description === 'string' &&
    typeof value.order === 'number';
}

function isPublishedTopic(value: unknown): value is PublishedCourseTopic {
  return isRecord(value) && typeof value.id === 'string' &&
    typeof value.unitId === 'string' && typeof value.title === 'string' &&
    typeof value.durationMinutes === 'number' && typeof value.videoUrl === 'string' &&
    typeof value.slidesUrl === 'string' && typeof value.slidesCount === 'number' &&
    typeof value.pdfUrl === 'string' && typeof value.hasQuiz === 'boolean' &&
    typeof value.hasPractice === 'boolean' && typeof value.practiceInstructions === 'string' &&
    typeof value.practiceRubric === 'string';
}

export function watchPublishedCourseCurriculum(
  courseId: string,
  onChange: (curriculum: PublishedCourseCurriculum | null) => void,
  onError: (error: Error) => void,
): () => void {
  let stopRevision = () => {};
  const stopIndex = onSnapshot(doc(db, 'course_curricula', courseId), snapshot => {
    stopRevision();
    stopRevision = () => {};
    if (!snapshot.exists()) {
      onChange(null);
      return;
    }

    const data = snapshot.data();
    const dataCourseId = data.courseId;
    const courseTitle = data.courseTitle;
    const instructorLead = data.instructorLead;
    const revision = data.activeRevision;
    if (typeof revision !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(revision) ||
        typeof dataCourseId !== 'string' || typeof courseTitle !== 'string' ||
        typeof instructorLead !== 'string') {
      onError(new Error('El temario publicado contiene datos inválidos.'));
      return;
    }

    let units: PublishedCourseUnit[] | null = null;
    let topics: PublishedCourseTopic[] | null = null;
    const publishWhenReady = () => {
      if (units && topics) {
        onChange({
          courseId: dataCourseId,
          courseTitle,
          instructorLead,
          revision,
          units,
          topics,
        });
      }
    };
    const revisionPath = `course_curricula/${courseId}/revisions/${revision}`;
    const stopUnits = onSnapshot(collection(db, `${revisionPath}/units`), result => {
      const documents = result.docs.map(item => item.data());
      if (!documents.every(isPublishedUnit)) {
        onError(new Error('El temario contiene unidades con datos inválidos.'));
        return;
      }
      units = documents;
      units.sort((left, right) => left.order - right.order);
      publishWhenReady();
    }, onError);
    const stopTopics = onSnapshot(collection(db, `${revisionPath}/topics`), result => {
      const documents = result.docs.map(item => item.data());
      if (!documents.every(isPublishedTopic)) {
        onError(new Error('El temario contiene lecciones con datos inválidos.'));
        return;
      }
      topics = documents;
      publishWhenReady();
    }, onError);
    stopRevision = () => {
      stopUnits();
      stopTopics();
    };
  }, onError);

  return () => {
    stopIndex();
    stopRevision();
  };
}
