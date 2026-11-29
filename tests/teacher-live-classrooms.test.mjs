import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { findActiveTeacherClassrooms } from '../src/lib/teacherLiveClassrooms.ts';

test('detecta clases activas de otros cursos sin duplicar consultas', async () => {
  const reads = [];
  const sessions = {
    english: { courseId: 'english', courseTitle: 'Inglés', isLive: true },
    web: { courseId: 'web', courseTitle: 'Programación', isLive: false },
  };
  const active = await findActiveTeacherClassrooms(['english', 'web', 'english'], async id => {
    reads.push(id);
    return sessions[id] || null;
  });
  assert.deepEqual(reads, ['english', 'web']);
  assert.deepEqual(active, [{ courseId: 'english', courseTitle: 'Inglés' }]);
});

test('no considera segura una verificación fallida o datos inconsistentes', async () => {
  await assert.rejects(findActiveTeacherClassrooms(['english'], async () => {
    throw new Error('Sin conexión');
  }), /Sin conexión/);
  await assert.rejects(findActiveTeacherClassrooms(['english'], async () => ({
    courseId: 'web', courseTitle: 'Programación', isLive: true,
  })), /verificar/);
  await assert.rejects(findActiveTeacherClassrooms(['invalid/id'], async () => null), /inválido/);
});
