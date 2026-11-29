interface CourseReference {
  id: string;
  title: string;
}

interface CurriculumReference {
  courseId: string;
  courseTitle: string;
}

export interface EnrolledCurriculum {
  id: string;
  title: string;
  curriculumKey: string | null;
}

const curriculumAliases: Record<string, string> = {
  'ingles-bilingue-caribe': 'ingles-bilingue-hoteleria',
  'programacion-web-fullstack': 'full-stack-web-dev',
};

export function getEnrolledCurricula(
  enrollments: string[],
  catalog: CourseReference[],
  curricula: Record<string, CurriculumReference>,
): EnrolledCurriculum[] {
  const result = new Map<string, EnrolledCurriculum>();

  for (const enrollment of enrollments) {
    const aliasId = Object.keys(curriculumAliases).find(id => curriculumAliases[id] === enrollment);
    const catalogCourse = catalog.find(course =>
      course.id === enrollment || course.title === enrollment || course.id === aliasId
    );
    const reference = catalogCourse?.id || enrollment;
    const curriculumKey = curriculumAliases[reference] ||
      (curricula[reference] ? reference : null);
    const curriculum = curriculumKey ? curricula[curriculumKey] : undefined;
    const key = curriculumKey || reference;

    if (!result.has(key)) {
      result.set(key, {
        id: catalogCourse?.id || reference,
        title: catalogCourse?.title || curriculum?.courseTitle || enrollment,
        curriculumKey: curriculum ? curriculumKey : null,
      });
    }
  }

  return [...result.values()];
}
