import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getTeacherCoursePresentation, recoverTeacherCourse } from '../src/lib/teacherCoursePresentation.ts';

test('muestra cursos completos sin alterar su precio o temario', () => {
  const units = [{ id: 'u1', title: 'Unidad 1', topics: [{ id: 't1', title: 'Tema', durationMinutes: 45 }] }];
  const result = getTeacherCoursePresentation({ price: 34.98, units });
  assert.equal(result.priceLabel, '$34.98 USD');
  assert.equal(result.units, units);
  assert.equal(result.canEdit, true);
});

test('recupera datos ausentes del catálogo sin confundir la cuota mensual con el precio individual', () => {
  const course = { id: 'course', title: 'Curso', status: 'published' };
  const publicCourse = {
    title: 'Curso', priceMonthly: '$24.99/m', syllabus: [
      { module: 'Unidad real', topics: ['Tema real'] },
    ],
  };
  const result = recoverTeacherCourse(course, publicCourse);
  assert.equal(result.price, undefined);
  assert.equal(result.units[0].topics[0].title, 'Tema real');
  assert.equal(result.units[0].topics[0].durationMinutes, 0);
  assert.equal(course.units, undefined);
});

test('no reemplaza el temario ni el precio privado existentes', () => {
  const units = [];
  const result = recoverTeacherCourse(
    { id: 'course', price: 15, units },
    { priceIndividual: 30, syllabus: [{ module: 'Otra', topics: ['Otro'] }] },
  );
  assert.equal(result.price, 15);
  assert.equal(result.units, units);
});

test('no recupera un temario público inválido', () => {
  const result = recoverTeacherCourse(
    { id: 'course' },
    { syllabus: [{ module: 'Unidad', topics: null }] },
  );
  assert.equal(result.units, undefined);
});

test('indica datos incompletos sin inventar precios ni permitir editar', () => {
  for (const price of [undefined, null, '34.98', NaN, Infinity, -1]) {
    const result = getTeacherCoursePresentation({ price, units: [] });
    assert.equal(result.priceLabel, 'Precio no disponible');
    assert.equal(result.canEdit, false);
  }
  for (const units of [undefined, null, [null], [{ id: 'u1', title: 'Unidad' }], [{ id: 'u1', title: 'Unidad', topics: [null] }]]) {
    const result = getTeacherCoursePresentation({ price: 10, units });
    assert.equal(result.units, null);
    assert.equal(result.canEdit, false);
  }
});
