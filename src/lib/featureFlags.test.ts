import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isFeatureEnabled } from './featureFlags.ts';

test('solo habilita las funciones con true, ignorando espacios y saltos de línea', () => {
  assert.equal(isFeatureEnabled('true'), true);
  assert.equal(isFeatureEnabled('true\r\n'), true);
  assert.equal(isFeatureEnabled('false'), false);
  assert.equal(isFeatureEnabled(undefined), false);
  assert.equal(isFeatureEnabled('TRUE'), false);
});
