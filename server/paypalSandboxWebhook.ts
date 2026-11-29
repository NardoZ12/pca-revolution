import { assertSandboxEnvironment, getSandboxAccessToken, isRecord, readSandboxJson, SANDBOX_API } from './paypalSandbox.ts';
import type { Environment, PayPalFetch } from './paypalSandbox.ts';

function requiredHeader(headers: Headers, name: string, maxLength: number): string {
  const value = headers.get(name)?.trim();
  if (!value || value.length > maxLength || /[\r\n]/.test(value)) {
    throw new Error('Faltan cabeceras válidas del webhook de PayPal.');
  }
  return value;
}

// Signature verification does not make an event idempotent or authorize access.
export async function verifySandboxWebhookSignature(
  headers: Headers,
  event: unknown,
  environment: Environment = process.env,
  fetcher: PayPalFetch = fetch,
): Promise<void> {
  assertSandboxEnvironment(environment);
  const webhookId = environment.PAYPAL_SANDBOX_WEBHOOK_ID?.trim();
  if (!webhookId || !/^[A-Za-z0-9-]{1,100}$/.test(webhookId) || webhookId.startsWith('MY_')) {
    throw new Error('Falta el identificador del webhook de PayPal Sandbox.');
  }
  if (!isRecord(event) || typeof event.id !== 'string' || !event.id.trim() ||
      typeof event.event_type !== 'string' || !event.event_type.trim() || !isRecord(event.resource)) {
    throw new Error('El evento de PayPal no es válido.');
  }
  const verification = {
    auth_algo: requiredHeader(headers, 'paypal-auth-algo', 100),
    cert_url: requiredHeader(headers, 'paypal-cert-url', 2048),
    transmission_id: requiredHeader(headers, 'paypal-transmission-id', 100),
    transmission_sig: requiredHeader(headers, 'paypal-transmission-sig', 1024),
    transmission_time: requiredHeader(headers, 'paypal-transmission-time', 100),
    webhook_id: webhookId,
    webhook_event: event,
  };
  const accessToken = await getSandboxAccessToken(environment, fetcher);
  const response = await fetcher(`${SANDBOX_API}/v1/notifications/verify-webhook-signature`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(verification),
    signal: AbortSignal.timeout(10000),
  });
  const result = await readSandboxJson(response, 'verificar el webhook');
  if (!isRecord(result) || result.verification_status !== 'SUCCESS') {
    throw new Error('No se pudo verificar la firma del webhook de PayPal.');
  }
}
