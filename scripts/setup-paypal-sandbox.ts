import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { COURSES_LIST } from '../src/data/coursesData.ts';
import { verifySandboxCoursePlanPricing } from '../server/paypalSandboxPlans.ts';

dotenv.config({ path: ['.env.local', '.env'] });

const api = 'https://api-m.sandbox.paypal.com';
const configPath = path.resolve(process.cwd(), '.pca-paypal-sandbox-plans.json');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function requestJson(url: string, token: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : {
        'Content-Type': 'application/json',
        'PayPal-Request-Id': randomUUID(),
      }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`PayPal Sandbox rechazó una configuración (HTTP ${response.status}).`);
  if (response.status === 204) return {};
  try {
    return await response.json();
  } catch {
    throw new Error('PayPal Sandbox devolvió una respuesta inválida.');
  }
}

function parsePlanMap(value: unknown): { productId?: string; plans: Record<string, string> } {
  if (!isRecord(value) || !isRecord(value.plans)) {
    throw new Error('El archivo local de planes de PayPal Sandbox no es válido.');
  }
  const plans: Record<string, string> = {};
  for (const [courseId, planId] of Object.entries(value.plans)) {
    if (typeof planId !== 'string' || !/^P-[A-Za-z0-9]{1,125}$/.test(planId)) {
      throw new Error('El archivo local contiene un identificador de plan inválido.');
    }
    plans[courseId] = planId;
  }
  if (value.productId !== undefined &&
      (typeof value.productId !== 'string' || !/^PROD-[A-Za-z0-9-]{1,120}$/.test(value.productId))) {
    throw new Error('El archivo local contiene un identificador de producto inválido.');
  }
  if (Object.keys(plans).length > 0 && typeof value.productId !== 'string') {
    throw new Error('Falta el producto asociado a los planes de PayPal Sandbox.');
  }
  const productId = typeof value.productId === 'string' ? value.productId : undefined;
  return { productId, plans };
}

async function main() {
  if (process.env.NODE_ENV === 'production' || process.env.PAYPAL_ENV !== 'sandbox') {
    throw new Error('La configuración de catálogos está permitida solo en PayPal Sandbox.');
  }
  const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const secret = process.env.PAYPAL_SECRET?.trim();
  if (!clientId || !secret || clientId.startsWith('MY_') || secret.startsWith('MY_')) {
    throw new Error('Faltan las credenciales de PayPal Sandbox en .env.local.');
  }
  const tokenResponse = await fetch(`${api}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });
  if (!tokenResponse.ok) throw new Error(`PayPal Sandbox rechazó la autorización (HTTP ${tokenResponse.status}).`);
  const tokenData: unknown = await tokenResponse.json();
  if (!isRecord(tokenData) || typeof tokenData.access_token !== 'string') {
    throw new Error('PayPal Sandbox no devolvió una autorización válida.');
  }
  const accessToken = tokenData.access_token;

  let saved: { productId?: string; plans: Record<string, string> } = { plans: {} };
  let savedContents: string | null = null;
  try {
    savedContents = await readFile(configPath, 'utf8');
  } catch (error) {
    if (!isRecord(error) || error.code !== 'ENOENT') {
      throw new Error('No se pudo leer la configuración local de planes de PayPal Sandbox.');
    }
  }
  if (savedContents !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(savedContents);
    } catch {
      throw new Error('La configuración local de planes de PayPal Sandbox no contiene JSON válido.');
    }
    saved = parsePlanMap(parsed);
  }
  if (!saved.productId) {
    const product = await requestJson(`${api}/v1/catalogs/products`, accessToken, {
      name: 'Punta Cana Academy - Cursos',
      description: 'Suscripciones mensuales individuales a cursos de Punta Cana Academy.',
      type: 'SERVICE',
    });
    if (!isRecord(product) || typeof product.id !== 'string' || !/^PROD-/.test(product.id)) {
      throw new Error('PayPal Sandbox no devolvió un producto válido.');
    }
    saved.productId = product.id;
  }

  for (const course of COURSES_LIST) {
    const existing = saved.plans[course.id];
    if (existing) {
      await verifySandboxCoursePlanPricing(course.id, existing, process.env);
      console.log(`Plan de Sandbox verificado: ${course.id}`);
      continue;
    }
    const amount = (Number(course.priceMonthly.replace(/^\$/, '').replace(/\/m$/, ''))).toFixed(2);
    const plan = await requestJson(`${api}/v1/billing/plans`, accessToken, {
      product_id: saved.productId,
      name: `${course.title} - mensual`,
      description: `Suscripción mensual para el curso ${course.title}.`,
      billing_cycles: [{
        frequency: { interval_unit: 'MONTH', interval_count: 1 },
        tenure_type: 'REGULAR',
        sequence: 1,
        total_cycles: 0,
        pricing_scheme: { fixed_price: { value: amount, currency_code: 'USD' } },
      }],
      payment_preferences: {
        auto_bill_outstanding: true,
        setup_fee_failure_action: 'CANCEL',
        payment_failure_threshold: 1,
      },
    });
    if (!isRecord(plan) || typeof plan.id !== 'string' || !/^P-/.test(plan.id)) {
      throw new Error(`PayPal Sandbox no devolvió un plan válido para ${course.id}.`);
    }
    await requestJson(`${api}/v1/billing/plans/${plan.id}/activate`, accessToken, {});
    await verifySandboxCoursePlanPricing(course.id, plan.id, process.env);
    saved.plans[course.id] = plan.id;
    await writeFile(configPath, `${JSON.stringify(saved, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    console.log(`Plan de Sandbox configurado: ${course.id}`);
  }
  await writeFile(configPath, `${JSON.stringify(saved, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  console.log('Planes Sandbox listos. No se crearon suscripciones ni se realizaron cobros.');
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'No se pudo configurar PayPal Sandbox.');
  process.exitCode = 1;
});
