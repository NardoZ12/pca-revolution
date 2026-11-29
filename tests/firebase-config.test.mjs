import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { resolveFirebaseConfig } from '../src/lib/firebaseConfig.ts';

const production = { projectId: 'production' };
const preview = { projectId: 'preview', apiKey: 'key', appId: 'app', authDomain: 'preview.test' };

test('la vista previa exige un proyecto diferente y una configuración completa', () => {
  assert.throws(() => resolveFirebaseConfig(production, undefined, true));
  assert.throws(() => resolveFirebaseConfig(production, JSON.stringify({ ...preview, projectId: 'production' }), true));
  assert.throws(() => resolveFirebaseConfig(production, JSON.stringify({ projectId: 'preview' }), true));
  assert.throws(() => resolveFirebaseConfig(production, '{', true));
  assert.deepEqual(resolveFirebaseConfig(production, JSON.stringify(preview), true), preview);
});

test('sin configuración alternativa conserva la configuración existente fuera de preview', () => {
  assert.equal(resolveFirebaseConfig(production, undefined, false), production);
});
