import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { getTeacherCoursePresentation } from '../src/lib/teacherCoursePresentation.ts';

test('muestra cursos completos sin alterar su precio o temario', () => {
  const units = [{ id: 'u1', title: 'Unidad 1', topics: [{ id: 't1', title: 'Tema', durationMinutes: 45 }] }];
  const result = getTeacherCoursePresentation({ price: 34.98, units });
  assert.equal(result.priceLabel, '$34.98 USD');
  assert.equal(result.units, units);
  assert.equal(result.canEdit, true);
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
