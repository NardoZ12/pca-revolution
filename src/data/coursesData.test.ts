import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { COURSES_LIST, getCoursePriceDisplay, getPublicCourseFields } from './coursesData.ts';

test('muestra el precio individual indicado por el docente', () => {
  const course = { ...COURSES_LIST[0], priceIndividual: 42.5 };
  assert.deepEqual(getCoursePriceDisplay(course), { label: 'Precio individual', value: '$42.50 USD' });
});

test('el marcador público de un borrador no incluye sus datos', () => {
  const course = { ...COURSES_LIST[0], priceIndividual: 42.5 };
  assert.deepEqual(getPublicCourseFields(course, 'draft', 'teacher-1'), {
    ownerUid: 'teacher-1',
    status: 'draft',
  });
  const published = getPublicCourseFields(course, 'published', 'teacher-1');
  assert.ok('title' in published);
  assert.equal(published.title, course.title);
});

test('no convierte las tarifas antiguas mensuales en compras individuales', () => {
  assert.deepEqual(getCoursePriceDisplay({ ...COURSES_LIST[0], priceMonthly: '$34.98/m' }), {
    label: 'Cuota mensual anterior',
    value: '$34.98/m USD',
  });
  assert.equal(getCoursePriceDisplay({ ...COURSES_LIST[0], priceMonthly: '' }).value, 'Precio no disponible');
});
