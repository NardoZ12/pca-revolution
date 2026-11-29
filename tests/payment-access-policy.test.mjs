import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { paymentAccessExpiresAt } from '../server/paymentAccessPolicy.ts';

test('mantiene el período pagado al cancelar y concede cinco días ante un fallo', () => {
  const paidThrough = Date.parse('2026-03-20T12:00:00Z');
  assert.equal(paymentAccessExpiresAt(paidThrough, 'active'), paidThrough);
  assert.equal(paymentAccessExpiresAt(paidThrough, 'cancelled'), paidThrough);
  assert.equal(paymentAccessExpiresAt(paidThrough, 'payment_failed'), Date.parse('2026-03-25T12:00:00Z'));
});

test('no concede acceso sin pago confirmado ni tras una revocación', () => {
  assert.equal(paymentAccessExpiresAt(null, 'active'), null);
  assert.equal(paymentAccessExpiresAt(null, 'payment_failed'), null);
  assert.equal(paymentAccessExpiresAt(Date.now(), 'revoked'), null);
  assert.throws(() => paymentAccessExpiresAt(NaN, 'active'), /fecha/);
  assert.throws(() => paymentAccessExpiresAt(0, 'active'), /fecha/);
  assert.throws(() => paymentAccessExpiresAt(Date.now(), 'unknown'), /estado/);
});
