import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { verifySandboxWebhookSignature } from '../server/paypalSandboxWebhook.ts';

const environment = {
  NODE_ENV: 'test',
  PAYPAL_ENV: 'sandbox',
  PAYPAL_CLIENT_ID: 'sandbox-client',
  PAYPAL_SECRET: 'sandbox-secret',
  PAYPAL_SANDBOX_WEBHOOK_ID: 'WEBHOOK-TEST',
};
const event = { id: 'EVENT-TEST', event_type: 'BILLING.SUBSCRIPTION.ACTIVATED', resource: { id: 'I-TEST' } };

function headers() {
  return new Headers({
    'PAYPAL-AUTH-ALGO': 'SHA256withRSA',
    'PAYPAL-CERT-URL': 'https://api.sandbox.paypal.com/v1/notifications/certs/TEST',
    'PAYPAL-TRANSMISSION-ID': 'TRANSMISSION-TEST',
    'PAYPAL-TRANSMISSION-SIG': 'test-signature',
    'PAYPAL-TRANSMISSION-TIME': '2026-01-01T00:00:00Z',
  });
}

function mockPayPal(result) {
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push({ url, options });
    return url.endsWith('/v1/oauth2/token')
      ? Response.json({ access_token: 'test-token' })
      : Response.json(result);
  };
  return { fetcher, requests };
}

test('verifica la firma en Sandbox usando el ID configurado y el evento completo', async () => {
  const { fetcher, requests } = mockPayPal({ verification_status: 'SUCCESS' });
  await verifySandboxWebhookSignature(headers(), event, environment, fetcher);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].url, 'https://api-m.sandbox.paypal.com/v1/notifications/verify-webhook-signature');
  assert.deepEqual(JSON.parse(requests[1].options.body), {
    auth_algo: 'SHA256withRSA',
    cert_url: 'https://api.sandbox.paypal.com/v1/notifications/certs/TEST',
    transmission_id: 'TRANSMISSION-TEST',
    transmission_sig: 'test-signature',
    transmission_time: '2026-01-01T00:00:00Z',
    webhook_id: 'WEBHOOK-TEST',
    webhook_event: event,
  });
});

test('rechaza firmas fallidas, desconocidas o respuestas incompletas', async () => {
  for (const result of [{ verification_status: 'FAILURE' }, { verification_status: 'PENDING' }, {}]) {
    await assert.rejects(() => verifySandboxWebhookSignature(headers(), event, environment, mockPayPal(result).fetcher), /firma/);
  }
});

test('rechaza configuración, eventos y cabeceras inválidas sin contactar PayPal', async () => {
  const noNetwork = () => { throw new Error('No debe conectarse'); };
  const missingHeader = headers();
  missingHeader.delete('paypal-transmission-sig');
  for (const [incomingHeaders, incomingEvent, env] of [
    [headers(), event, { ...environment, NODE_ENV: 'production' }],
    [headers(), event, { ...environment, PAYPAL_ENV: 'live' }],
    [headers(), event, { ...environment, PAYPAL_SANDBOX_WEBHOOK_ID: '' }],
    [missingHeader, event, environment],
    [headers(), { ...event, resource: null }, environment],
    [headers(), { ...event, id: '' }, environment],
  ]) {
    await assert.rejects(() => verifySandboxWebhookSignature(incomingHeaders, incomingEvent, env, noNetwork));
  }
});

test('un error de PayPal no se convierte en verificación exitosa ni expone la respuesta', async () => {
  let callCount = 0;
  const fetcher = async () => {
    callCount += 1;
    return callCount === 1
      ? Response.json({ access_token: 'test-token' })
      : new Response('private provider response', { status: 503 });
  };
  await assert.rejects(
    () => verifySandboxWebhookSignature(headers(), event, environment, fetcher),
    error => error.message.includes('HTTP 503') && !error.message.includes('private provider response'),
  );
});
