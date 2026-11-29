import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import express from 'express';
import { disabledPayPalHandler } from '../server/paypalDisabled.ts';
import vercelHandler from '../api/paypal/[...path].ts';
import { loadPayPalSdk, createPayPalOrder, capturePayPalOrder, recordPaymentInDatabase } from '../src/lib/paypal.ts';

test('los endpoints antiguos rechazan órdenes, capturas y webhooks', async (t) => {
  const app = express();
  app.use('/api/paypal', disabledPayPalHandler);
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}/api/paypal`;

  for (const [path, method] of [['status', 'GET'], ['create-order', 'POST'], ['capture-order', 'POST'], ['webhook', 'POST']]) {
    const response = await fetch(`${base}/${path}`, { method });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.match(body.error, /suspendidos/);
    assert.equal(body.success, undefined);
  }
});

test('la función de Vercel también rechaza los pagos antiguos', () => {
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  vercelHandler({ method: 'POST' }, response);
  assert.equal(response.statusCode, 503);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.match(response.body.error, /suspendidos/);
  assert.equal(response.body.success, undefined);
});

test('el cliente no crea, captura ni registra pagos mientras están suspendidos', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('No debe contactar al proveedor'); };
  try {
    for (const operation of [
      () => loadPayPalSdk(),
      () => createPayPalOrder({ amount: 34.98, concept: 'Curso', studentEmail: 'student@example.test', studentName: 'Estudiante' }),
      () => capturePayPalOrder('order-1'),
      () => recordPaymentInDatabase({ transactionId: 'payment-1', studentUid: 'student-1', studentEmail: 'student@example.test', amount: 34.98, currency: 'USD', concept: 'Curso', status: 'COMPLETED', gateway: 'paypal_js_sdk' }),
    ]) {
      await assert.rejects(operation, /suspendidos/);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
