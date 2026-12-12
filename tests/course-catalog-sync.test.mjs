import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { COURSES_LIST, mergeCourseCatalog } from '../src/data/coursesData.ts';

test('el catálogo refleja los datos publicados actuales, incluidos los valores vacíos', () => {
  const base = COURSES_LIST[0];
  const published = {
    ...base,
    status: 'published',
    description: 'Descripción actualizada',
    longDescription: 'Texto largo actualizado',
    highlights: [],
    whatYouWillLearn: ['Tema nuevo'],
    syllabus: [{ module: 'Módulo nuevo', duration: 'Por definir', topics: ['Lección nueva'] }],
  };

  const [course] = mergeCourseCatalog([base], [published]);

  assert.equal(course.description, 'Descripción actualizada');
  assert.equal(course.longDescription, 'Texto largo actualizado');
  assert.deepEqual(course.highlights, []);
  assert.deepEqual(course.whatYouWillLearn, ['Tema nuevo']);
  assert.deepEqual(course.syllabus, published.syllabus);
});

test('los cursos oficiales no publicados no reaparecen por el catálogo de respaldo', () => {
  const base = COURSES_LIST[0];
  const draft = { id: base.id, status: 'draft', ownerUid: 'teacher-a' };
  const deleted = { id: 'legacy-course', status: 'deleted', ownerUid: 'teacher-a' };
  const customPublished = {
    ...base,
    id: 'teacher-course',
    status: 'published',
    ownerUid: 'teacher-b',
    title: 'Curso docente',
  };

  const merged = mergeCourseCatalog([base], [draft, deleted, customPublished]);

  assert.equal(merged.some(course => course.id === base.id), false);
  assert.equal(merged.some(course => course.id === 'legacy-course'), false);
  assert.equal(merged.find(course => course.id === 'teacher-course')?.title, 'Curso docente');
});
