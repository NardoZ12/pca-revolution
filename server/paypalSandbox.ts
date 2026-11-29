export const SANDBOX_API = 'https://api-m.sandbox.paypal.com';

export type Environment = Readonly<Record<string, string | undefined>>;
export type PayPalFetch = typeof fetch;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assertSandboxEnvironment(environment: Environment): void {
  if (environment.NODE_ENV === 'production' || environment.PAYPAL_ENV !== 'sandbox') {
    throw new Error('Esta operación solo está permitida en PayPal Sandbox fuera de producción.');
  }
}

export async function readSandboxJson(response: Response, step: string): Promise<unknown> {
  if (!response.ok) throw new Error(`PayPal Sandbox rechazó ${step} (HTTP ${response.status}).`);
  try {
    return await response.json();
  } catch {
    throw new Error(`PayPal Sandbox devolvió una respuesta inválida al ${step}.`);
  }
}

export async function getSandboxAccessToken(environment: Environment, fetcher: PayPalFetch): Promise<string> {
  assertSandboxEnvironment(environment);
  const clientId = environment.PAYPAL_CLIENT_ID?.trim();
  const secret = environment.PAYPAL_SECRET?.trim();
  if (!clientId || !secret || clientId.startsWith('MY_') || secret.startsWith('MY_')) {
    throw new Error('Faltan las credenciales de PayPal Sandbox.');
  }
  const response = await fetcher(`${SANDBOX_API}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10000),
  });
  const data = await readSandboxJson(response, 'solicitar autorización');
  if (!isRecord(data) || typeof data.access_token !== 'string' || !data.access_token.trim()) {
    throw new Error('PayPal Sandbox no devolvió una autorización válida.');
  }
  return data.access_token;
}
