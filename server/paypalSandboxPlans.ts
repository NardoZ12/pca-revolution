import { assertSandboxEnvironment, getSandboxAccessToken, isRecord, readSandboxJson, SANDBOX_API } from './paypalSandbox.ts';
import type { Environment, PayPalFetch } from './paypalSandbox.ts';

const COURSE_MONTHLY_CENTS: Readonly<Record<string, number>> = Object.freeze({
  'ingles-bilingue-caribe': 3498,
  'programacion-web-fullstack': 1945,
  'turismo-hospitalidad-lujo': 2999,
  'inteligencia-artificial-creativa': 4130,
  'liderazgo-comercial-caribe': 2999,
  'marketing-digital-turistico': 2499,
});

export function getSandboxCourseMonthlyCents(courseId: string): number {
  if (!Object.hasOwn(COURSE_MONTHLY_CENTS, courseId)) {
    throw new Error('El curso no tiene un precio mensual configurado.');
  }
  return COURSE_MONTHLY_CENTS[courseId];
}

function amountInCents(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function verifyPlan(plan: unknown, planId: string, expectedCents: number): void {
  if (!isRecord(plan) || plan.id !== planId || plan.status !== 'ACTIVE' ||
      (plan.quantity_supported != null && plan.quantity_supported !== false) || !Array.isArray(plan.billing_cycles) ||
      plan.billing_cycles.length !== 1) {
    throw new Error('El plan de PayPal no es un plan mensual válido.');
  }
  const cycle: unknown = plan.billing_cycles[0];
  if (!isRecord(cycle) || cycle.tenure_type !== 'REGULAR' ||
      cycle.sequence !== 1 || cycle.total_cycles !== 0 ||
      !isRecord(cycle.frequency) || cycle.frequency.interval_unit !== 'MONTH' ||
      cycle.frequency.interval_count !== 1 || !isRecord(cycle.pricing_scheme) ||
      !isRecord(cycle.pricing_scheme.fixed_price) ||
      cycle.pricing_scheme.fixed_price.currency_code !== 'USD' ||
      amountInCents(cycle.pricing_scheme.fixed_price.value) !== expectedCents ||
      cycle.pricing_scheme.tiers != null || cycle.pricing_scheme.pricing_model != null) {
    throw new Error('El importe o ciclo del plan de PayPal no coincide con el curso.');
  }
  if (!isRecord(plan.payment_preferences)) {
    throw new Error('Faltan las condiciones de pago del plan de PayPal.');
  }
  const setupFee = plan.payment_preferences.setup_fee;
  if (setupFee != null && (!isRecord(setupFee) || setupFee.currency_code !== 'USD' || amountInCents(setupFee.value) !== 0)) {
    throw new Error('El plan de PayPal incluye una cuota inicial no autorizada.');
  }
  const taxes = plan.taxes;
  if (taxes != null && (!isRecord(taxes) || amountInCents(taxes.percentage) !== 0)) {
    throw new Error('El plan de PayPal incluye impuestos no configurados.');
  }
}

// Price validation alone does not bind a PayPal plan to a course or authorize an enrollment.
export async function verifySandboxCoursePlanPricing(
  courseId: string,
  planId: string,
  environment: Environment = process.env,
  fetcher: PayPalFetch = fetch,
): Promise<{ courseId: string; planId: string; monthlyCents: number; currency: 'USD' }> {
  assertSandboxEnvironment(environment);
  if (!Object.hasOwn(COURSE_MONTHLY_CENTS, courseId) || !/^P-[A-Za-z0-9]{1,125}$/.test(planId)) {
    throw new Error('El curso o el identificador de plan no es válido.');
  }
  const accessToken = await getSandboxAccessToken(environment, fetcher);
  const response = await fetcher(`${SANDBOX_API}/v1/billing/plans/${planId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10000),
  });
  const plan = await readSandboxJson(response, 'consultar el plan');
  const monthlyCents = getSandboxCourseMonthlyCents(courseId);
  verifyPlan(plan, planId, monthlyCents);
  return { courseId, planId, monthlyCents, currency: 'USD' };
}
