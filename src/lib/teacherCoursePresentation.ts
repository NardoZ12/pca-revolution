import type { TeacherCourse } from '../types/instructor.ts';
import type { Course } from '../data/coursesData.ts';

export function recoverTeacherCourse(course: TeacherCourse, publicCourse?: Course): TeacherCourse {
  if (!publicCourse) return course;
  const price = course.price;
  const publicPrice = publicCourse.priceIndividual;
  return {
    ...course,
    title: course.title ?? publicCourse.title,
    subtitle: course.subtitle ?? publicCourse.subtitle,
    category: course.category ?? publicCourse.category,
    enrolledStudentsCount: course.enrolledStudentsCount ?? publicCourse.students,
    rating: course.rating ?? publicCourse.rating,
    thumbnail: course.thumbnail ?? publicCourse.coverImage,
    description: course.description ?? publicCourse.description,
    level: course.level ?? publicCourse.level,
    duration: course.duration ?? publicCourse.duration,
    schedule: course.schedule ?? publicCourse.schedule,
    certification: course.certification ?? publicCourse.certification,
    ...(price == null && typeof publicPrice === 'number' && Number.isFinite(publicPrice) && publicPrice > 0
      ? { price: publicPrice } : {}),
    ...(course.units == null && Array.isArray(publicCourse.syllabus) && publicCourse.syllabus.length > 0 &&
      publicCourse.syllabus.every(unit => unit && typeof unit.module === 'string' &&
        Array.isArray(unit.topics) && unit.topics.every(topic => typeof topic === 'string'))
      ? {
          units: publicCourse.syllabus.map((unit, unitIndex) => ({
            id: `u-${unitIndex + 1}`,
            title: unit.module,
            topics: unit.topics.map((title, topicIndex) => ({
              id: `t-${unitIndex + 1}-${topicIndex + 1}`,
              title,
              durationMinutes: 0,
              hasQuiz: false,
              hasPractice: false,
            })),
          })),
        }
      : {}),
  };
}

export function getTeacherCoursePresentation(course: TeacherCourse) {
  const price = course.price;
  const validPrice = typeof price === 'number' && Number.isFinite(price) && price >= 0;
  const units = Array.isArray(course.units) && course.units.every(unit =>
    unit && typeof unit.id === 'string' && typeof unit.title === 'string' &&
    Array.isArray(unit.topics) && unit.topics.every(topic =>
      topic && typeof topic.id === 'string' && typeof topic.title === 'string' &&
      typeof topic.durationMinutes === 'number' && Number.isFinite(topic.durationMinutes)
    )
  ) ? course.units : null;

  return {
    priceLabel: validPrice ? `$${price.toFixed(2)} USD` : 'Precio no disponible',
    units,
    canEdit: validPrice && units !== null,
  };
}
