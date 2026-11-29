import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getEnrolledCurricula } from './curriculumEnrollment.ts';

const catalog = [
  { id: 'ingles-bilingue-caribe', title: 'Inglés' },
  { id: 'programacion-web-fullstack', title: 'Programación' },
  { id: 'other-course', title: 'Otro curso' },
];
const curricula = {
  'ingles-bilingue-hoteleria': { courseId: 'ingles-bilingue-hoteleria', courseTitle: 'Inglés' },
  'full-stack-web-dev': { courseId: 'full-stack-web-dev', courseTitle: 'Programación' },
};

test('solo incluye matrículas y relaciona los identificadores antiguos y del catálogo', () => {
  assert.deepEqual(getEnrolledCurricula(['ingles-bilingue-caribe', 'Inglés'], catalog, curricula), [
    { id: 'ingles-bilingue-caribe', title: 'Inglés', curriculumKey: 'ingles-bilingue-hoteleria' },
  ]);
  assert.deepEqual(getEnrolledCurricula(['full-stack-web-dev'], catalog, curricula), [
    { id: 'programacion-web-fullstack', title: 'Programación', curriculumKey: 'full-stack-web-dev' },
  ]);
  assert.deepEqual(getEnrolledCurricula([], catalog, curricula), []);
});

test('un curso inscrito sin plan no recibe el plan de otro curso', () => {
  assert.deepEqual(getEnrolledCurricula(['other-course', 'unknown-course'], catalog, curricula), [
    { id: 'other-course', title: 'Otro curso', curriculumKey: null },
    { id: 'unknown-course', title: 'unknown-course', curriculumKey: null },
  ]);
});
