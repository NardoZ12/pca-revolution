import type { TeacherCourse } from '../types/instructor.ts';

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
