import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { assertStudyProgressConfiguration } from './studyProgress.ts';

test('la sincronización del progreso exige matrículas verificadas', () => {
  assert.throws(() => assertStudyProgressConfiguration(true, false), /matrículas verificadas/);
  assert.doesNotThrow(() => assertStudyProgressConfiguration(true, true));
  assert.doesNotThrow(() => assertStudyProgressConfiguration(false, false));
});
