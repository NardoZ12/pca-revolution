import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { verifySandboxCoursePlanPricing } from '../server/paypalSandboxPlans.ts';
import { COURSES_LIST } from '../src/data/coursesData.ts';

const environment = {
  NODE_ENV: 'test',
  PAYPAL_ENV: 'sandbox',
  PAYPAL_CLIENT_ID: 'sandbox-client',
  PAYPAL_SECRET: 'sandbox-secret',
};
const courseId = 'ingles-bilingue-caribe';
const planId = 'P-TEST123';

function validPlan() {
  return {
    id: planId,
    status: 'ACTIVE',
    quantity_supported: false,
    billing_cycles: [{
      tenure_type: 'REGULAR',
      sequence: 1,
      total_cycles: 0,
      frequency: { interval_unit: 'MONTH', interval_count: 1 },
      pricing_scheme: { fixed_price: { currency_code: 'USD', value: '34.98' } },
    }],
    payment_preferences: { setup_fee: { currency_code: 'USD', value: '0.00' } },
  };
}

function mockPayPal(plan) {
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/v1/oauth2/token')) {
      return Response.json({ access_token: 'test-token' });
    }
    return Response.json(plan);
  };
  return { fetcher, requests };
}

test('comprueba un plan Sandbox mensual frente al precio del curso', async () => {
  const { fetcher, requests } = mockPayPal(validPlan());
  const result = await verifySandboxCoursePlanPricing(courseId, planId, environment, fetcher);
  assert.deepEqual(result, { courseId, planId, monthlyCents: 3498, currency: 'USD' });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://api-m.sandbox.paypal.com/v1/oauth2/token');
  assert.equal(requests[1].url, `https://api-m.sandbox.paypal.com/v1/billing/plans/${planId}`);
});

test('verifica el precio mensual de cada curso del catálogo base', async () => {
  for (const course of COURSES_LIST) {
    const plan = validPlan();
    plan.billing_cycles[0].pricing_scheme.fixed_price.value = course.priceMonthly.replace(/^\$/, '').replace(/\/m$/, '');
    const result = await verifySandboxCoursePlanPricing(course.id, planId, environment, mockPayPal(plan).fetcher);
    assert.equal(result.monthlyCents, Math.round(Number(plan.billing_cycles[0].pricing_scheme.fixed_price.value) * 100));
  }
});

test('rechaza producción, credenciales ausentes y cursos o planes inválidos antes de contactar PayPal', async () => {
  const fetcher = () => { throw new Error('No debe conectarse'); };
  for (const [course, plan, env] of [
    [courseId, planId, { ...environment, NODE_ENV: 'production' }],
    [courseId, planId, { ...environment, PAYPAL_ENV: 'live' }],
    [courseId, planId, { ...environment, PAYPAL_SECRET: '' }],
    ['curso-desconocido', planId, environment],
    [courseId, 'P-../other', environment],
  ]) {
    await assert.rejects(() => verifySandboxCoursePlanPricing(course, plan, env, fetcher));
  }
});

test('rechaza diferencias de precio, cobros adicionales o ciclos distintos', async () => {
  const mutations = [
    p => { p.status = 'INACTIVE'; },
    p => { p.id = 'P-OTHER'; },
    p => { p.quantity_supported = true; },
    p => { p.billing_cycles[0].pricing_scheme.fixed_price.value = '34.99'; },
    p => { p.billing_cycles[0].pricing_scheme.fixed_price.currency_code = 'EUR'; },
    p => { p.billing_cycles[0].frequency.interval_count = 2; },
    p => { p.billing_cycles[0].total_cycles = 12; },
    p => { p.billing_cycles.push({ tenure_type: 'TRIAL' }); },
    p => { p.billing_cycles[0].pricing_scheme.tiers = []; },
    p => { p.payment_preferences.setup_fee.value = '1.00'; },
    p => { p.taxes = { percentage: '10' }; },
  ];
  for (const mutate of mutations) {
    const plan = validPlan();
    mutate(plan);
    await assert.rejects(() => verifySandboxCoursePlanPricing(courseId, planId, environment, mockPayPal(plan).fetcher));
  }
});

test('no interpreta errores o respuestas inválidas como una validación correcta', async () => {
  await assert.rejects(
    () => verifySandboxCoursePlanPricing(courseId, planId, environment, async () => new Response('sensitive error', { status: 401 })),
    error => error.message.includes('HTTP 401') && !error.message.includes('sensitive error'),
  );
  await assert.rejects(
    () => verifySandboxCoursePlanPricing(courseId, planId, environment, async () => new Response('not json')),
    /respuesta inválida/,
  );
  await assert.rejects(
    () => verifySandboxCoursePlanPricing(courseId, planId, environment, async () => Response.json({})),
    /autorización válida/,
  );
});
