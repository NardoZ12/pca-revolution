import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { performJustificationReview } from '../src/lib/justificationReviewResult.ts';

test('una revisión fallida devuelve error y no un resultado de éxito', async () => {
  const failure = new Error('Firestore unavailable');
  const result = await performJustificationReview(async () => {
    throw failure;
  });

  assert.deepEqual(result, { ok: false, error: failure });
});

test('una revisión exitosa solo se confirma después de completar la escritura', async () => {
  let persisted = false;
  const result = await performJustificationReview(async () => {
    persisted = true;
  });

  assert.equal(persisted, true);
  assert.deepEqual(result, { ok: true });
});
