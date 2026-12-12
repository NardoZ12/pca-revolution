import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { paymentAccessExpiresAt } from './paymentAccessPolicy.ts';
import { assertSandboxEnvironment, getSandboxAccessToken, isRecord, readSandboxJson, SANDBOX_API } from './paypalSandbox.ts';
import type { Environment, PayPalFetch } from './paypalSandbox.ts';
import { getSandboxCourseMonthlyCents } from './paypalSandboxPlans.ts';

const pendingCheckoutTtlMs = 15 * 60 * 1000;

interface SubscriptionPlanMap {
  productId: string;
  plans: Record<string, string>;
}

interface SubscriptionDependencies {
  environment: Environment;
  auth: Auth;
  firestore: Firestore;
  fetcher: PayPalFetch;
  now: () => number;
  loadPlans: () => Promise<SubscriptionPlanMap>;
}

export interface PayPalApiRequest {
  method: string;
  action: unknown;
  body: unknown;
  authorization?: string;
  headers: Headers;
}

export interface PayPalApiResponse {
  status: number;
  body: Record<string, unknown>;
}

function assertEnabled(environment: Environment): void {
  assertSandboxEnvironment(environment);
  if (environment.PAYPAL_SUBSCRIPTIONS_READY !== 'true') {
    throw new Error('Las suscripciones aún no están habilitadas para pruebas.');
  }
}

function bearerToken(value: string | undefined): string {
  const token = value?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw new Error('Inicia sesión para continuar.');
  return token;
}

async function getVerifiedUser(auth: Auth, authorization: string | undefined): Promise<DecodedIdToken> {
  const user = await auth.verifyIdToken(bearerToken(authorization), true);
  if (!user.uid || user.email_verified !== true || typeof user.email !== 'string' || !user.email.trim()) {
    throw new Error('Verifica el correo de tu cuenta antes de suscribirte.');
  }
  const account = await auth.getUser(user.uid);
  if (account.disabled || !account.emailVerified || !account.email ||
      account.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
    throw new Error('No se pudo verificar tu cuenta.');
  }
  return user;
}

async function defaultLoadPlans(): Promise<SubscriptionPlanMap> {
  const file = path.resolve(process.cwd(), '.pca-paypal-sandbox-plans.json');
  let contents: string;
  try {
    contents = await readFile(file, 'utf8');
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') {
      throw new Error('Faltan los planes de PayPal Sandbox. Ejecuta npm run paypal:setup-sandbox.');
    }
    throw new Error('No se pudo leer la configuración local de planes de PayPal Sandbox.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new Error('La configuración local de planes de PayPal Sandbox no contiene JSON válido.');
  }
  if (!isRecord(parsed) || typeof parsed.productId !== 'string' ||
      !/^PROD-[A-Za-z0-9-]{1,120}$/.test(parsed.productId) || !isRecord(parsed.plans)) {
    throw new Error('El archivo local de planes de PayPal Sandbox no es válido.');
  }
  const plans: Record<string, string> = {};
  for (const [courseId, planId] of Object.entries(parsed.plans)) {
    if (typeof planId !== 'string' || !/^P-[A-Za-z0-9]{1,125}$/.test(planId)) {
      throw new Error('La configuración de planes de PayPal contiene datos inválidos.');
    }
    plans[courseId] = planId;
  }
  return { productId: parsed.productId, plans };
}

async function getSubscription(
  subscriptionId: string,
  environment: Environment,
  fetcher: PayPalFetch,
): Promise<Record<string, unknown>> {
  if (!/^I-[A-Za-z0-9-]{2,127}$/.test(subscriptionId)) throw new Error('La suscripción de PayPal no es válida.');
  const token = await getSandboxAccessToken(environment, fetcher);
  const response = await fetcher(`${SANDBOX_API}/v1/billing/subscriptions/${subscriptionId}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000),
  });
  const data = await readSandboxJson(response, 'consultar la suscripción');
  if (!isRecord(data) || data.id !== subscriptionId) throw new Error('PayPal devolvió una suscripción inválida.');
  return data;
}

function success(status: number, body: Record<string, unknown>): PayPalApiResponse {
  return { status, body };
}

function errorResponse(error: unknown): PayPalApiResponse {
  if (error instanceof Error &&
      (/Inicia sesión|Verifica el correo|No se pudo verificar tu cuenta/.test(error.message))) {
    return success(401, { error: error.message });
  }
  if (error instanceof Error &&
      (/no es válida|no tiene un precio|no coincide|no es propietario|vencido|no pertenece/.test(error.message))) {
    return success(400, { error: error.message });
  }
  if (error instanceof Error && /Ya tienes acceso activo|Ya existe una suscripción activa/.test(error.message)) {
    return success(409, { error: error.message });
  }
  console.error('Falló el proceso de suscripción PayPal.', error instanceof Error ? error.name : 'Error');
  return success(503, { error: 'No se pudo completar la operación de PayPal. Inténtalo más tarde.' });
}

async function prepareCheckout(
  dependencies: SubscriptionDependencies,
  authorization: string | undefined,
  body: unknown,
): Promise<PayPalApiResponse> {
  if (!isRecord(body) || typeof body.courseId !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(body.courseId)) {
    return success(400, { error: 'Selecciona un curso válido.' });
  }
  const user = await getVerifiedUser(dependencies.auth, authorization);
  const courseId = body.courseId;
  const amountCents = getSandboxCourseMonthlyCents(courseId);
  const plans = await dependencies.loadPlans();
  const planId = plans.plans[courseId];
  if (!planId) throw new Error('El curso no tiene un plan de PayPal configurado.');
  const token = await getSandboxAccessToken(dependencies.environment, dependencies.fetcher);
  const planResponse = await dependencies.fetcher(`${SANDBOX_API}/v1/billing/plans/${planId}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000),
  });
  const plan = await readSandboxJson(planResponse, 'validar el plan');
  if (!isRecord(plan) || plan.id !== planId || plan.status !== 'ACTIVE' ||
      !Array.isArray(plan.billing_cycles) || plan.billing_cycles.length !== 1) {
    throw new Error('El plan de PayPal no está activo ni tiene el formato esperado.');
  }
  const cycle = plan.billing_cycles[0];
  if (!isRecord(cycle) || cycle.tenure_type !== 'REGULAR' ||
      cycle.total_cycles !== 0 || !isRecord(cycle.frequency) ||
      cycle.frequency.interval_unit !== 'MONTH' || cycle.frequency.interval_count !== 1 ||
      !isRecord(cycle.pricing_scheme) || !isRecord(cycle.pricing_scheme.fixed_price) ||
      cycle.pricing_scheme.fixed_price.currency_code !== 'USD' ||
      cycle.pricing_scheme.fixed_price.value !== `${Math.floor(amountCents / 100)}.${String(amountCents % 100).padStart(2, '0')}`) {
    throw new Error('El precio del plan de PayPal no coincide con el precio publicado.');
  }
  const course = await dependencies.firestore.doc(`courses/${courseId}`).get();
  if (!course.exists || course.get('status') !== 'published') {
    return success(400, { error: 'El curso no está disponible para compra.' });
  }
  const existingAccess = await dependencies.firestore.doc(`students/${user.uid}/course_access/${courseId}`).get();
  const expiresAt = existingAccess.get('expiresAt');
  const requiresManualCode = existingAccess.get('requiresManualCode') === true &&
    existingAccess.get('manualCodeRedeemed') !== true;
  if (existingAccess.get('active') === true && expiresAt instanceof Timestamp &&
      expiresAt.toMillis() > dependencies.now() && !requiresManualCode) {
    return success(409, { error: 'Ya tienes acceso activo a este curso.' });
  }
  const existingSubscriptions = await dependencies.firestore.collection('sandbox_payment_subscriptions')
    .where('studentUid', '==', user.uid).get();
  if (existingSubscriptions.docs.some(item => item.get('courseId') === courseId &&
      ['active', 'pending'].includes(String(item.get('status'))))) {
    return success(409, { error: 'Ya existe una suscripción activa o pendiente para este curso.' });
  }
  const checkoutRef = dependencies.firestore.collection('sandbox_payment_checkouts').doc();
  await checkoutRef.create({
    studentUid: user.uid,
    studentEmail: user.email!.trim().toLowerCase(),
    courseId,
    planId,
    amountCents,
    currency: 'USD',
    status: 'pending',
    expiresAt: Timestamp.fromMillis(dependencies.now() + pendingCheckoutTtlMs),
    createdAt: FieldValue.serverTimestamp(),
  });
  const clientId = dependencies.environment.PAYPAL_CLIENT_ID?.trim();
  if (!clientId || clientId.startsWith('MY_')) throw new Error('Falta el Client ID de PayPal Sandbox.');
  return success(200, {
    checkoutId: checkoutRef.id,
    planId,
    clientId,
    courseId,
    courseTitle: course.get('title'),
    amount: `${Math.floor(amountCents / 100)}.${String(amountCents % 100).padStart(2, '0')}`,
    currency: 'USD',
    interval: 'MONTH',
  });
}

async function finalizeCheckout(
  dependencies: SubscriptionDependencies,
  authorization: string | undefined,
  body: unknown,
): Promise<PayPalApiResponse> {
  if (!isRecord(body) || typeof body.checkoutId !== 'string' ||
      !/^[A-Za-z0-9]{20}$/.test(body.checkoutId) || typeof body.subscriptionId !== 'string') {
    return success(400, { error: 'La confirmación de suscripción no es válida.' });
  }
  const user = await getVerifiedUser(dependencies.auth, authorization);
  const checkoutRef = dependencies.firestore.doc(`sandbox_payment_checkouts/${body.checkoutId}`);
  const checkout = await checkoutRef.get();
  if (!checkout.exists || checkout.get('studentUid') !== user.uid ||
      checkout.get('status') !== 'pending' ||
      !(checkout.get('expiresAt') instanceof Timestamp) ||
      checkout.get('expiresAt').toMillis() <= dependencies.now()) {
    return success(400, { error: 'La solicitud de pago venció o no pertenece a esta cuenta.' });
  }
  const subscription = await getSubscription(body.subscriptionId, dependencies.environment, dependencies.fetcher);
  if (subscription.plan_id !== checkout.get('planId') || subscription.custom_id !== body.checkoutId ||
      !isRecord(subscription.subscriber) ||
      typeof subscription.subscriber.email_address !== 'string' ||
      subscription.subscriber.email_address.trim().toLowerCase() !== user.email!.trim().toLowerCase() ||
      !['ACTIVE', 'APPROVAL_PENDING'].includes(String(subscription.status))) {
    return success(400, { error: 'PayPal no pudo confirmar la suscripción seleccionada.' });
  }
  const bindingRef = dependencies.firestore.doc(`sandbox_payment_subscriptions/${body.subscriptionId}`);
  await dependencies.firestore.runTransaction(async transaction => {
    const [currentCheckout, existingBinding] = await transaction.getAll(checkoutRef, bindingRef);
    if (!currentCheckout.exists || currentCheckout.get('studentUid') !== user.uid ||
        currentCheckout.get('status') !== 'pending' ||
        !(currentCheckout.get('expiresAt') instanceof Timestamp) ||
        currentCheckout.get('expiresAt').toMillis() <= dependencies.now()) {
      throw new Error('La solicitud de pago venció o no pertenece a esta cuenta.');
    }
    if (existingBinding.exists) {
      if (existingBinding.get('checkoutId') !== body.checkoutId ||
          existingBinding.get('studentUid') !== user.uid) {
        throw new Error('La suscripción no pertenece a esta cuenta.');
      }
      return;
    }
    transaction.create(bindingRef, {
      checkoutId: body.checkoutId,
      studentUid: user.uid,
      studentEmail: user.email!.trim().toLowerCase(),
      courseId: currentCheckout.get('courseId'),
      planId: currentCheckout.get('planId'),
      amountCents: currentCheckout.get('amountCents'),
      currency: 'USD',
      status: subscription.status === 'ACTIVE' ? 'active' : 'pending',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.update(checkoutRef, {
      status: 'subscription_created',
      subscriptionId: body.subscriptionId,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return success(200, { status: 'awaiting_payment_confirmation' });
}

async function cancelSubscription(
  dependencies: SubscriptionDependencies,
  authorization: string | undefined,
  body: unknown,
): Promise<PayPalApiResponse> {
  if (!isRecord(body) || typeof body.subscriptionId !== 'string' ||
      !/^I-[A-Za-z0-9-]{2,127}$/.test(body.subscriptionId)) {
    return success(400, { error: 'Selecciona una suscripción válida.' });
  }
  const user = await getVerifiedUser(dependencies.auth, authorization);
  const bindingRef = dependencies.firestore.doc(`sandbox_payment_subscriptions/${body.subscriptionId}`);
  const binding = await bindingRef.get();
  if (!binding.exists || binding.get('studentUid') !== user.uid) {
    return success(404, { error: 'No se encontró una suscripción de esta cuenta.' });
  }
  const token = await getSandboxAccessToken(dependencies.environment, dependencies.fetcher);
  const response = await dependencies.fetcher(
    `${SANDBOX_API}/v1/billing/subscriptions/${body.subscriptionId}/cancel`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Cancelada por el estudiante' }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error(`PayPal Sandbox rechazó cancelar la suscripción (HTTP ${response.status}).`);
  await bindingRef.update({
    status: 'cancelled',
    updatedAt: FieldValue.serverTimestamp(),
  });
  return success(200, { status: 'cancelled', access: 'until_paid_period_ends' });
}

async function listSubscriptions(
  dependencies: SubscriptionDependencies,
  authorization: string | undefined,
): Promise<PayPalApiResponse> {
  const user = await getVerifiedUser(dependencies.auth, authorization);
  const snapshot = await dependencies.firestore.collection('sandbox_payment_subscriptions')
    .where('studentUid', '==', user.uid).get();
  const subscriptions = await Promise.all(snapshot.docs.map(async item => {
    const courseId = item.get('courseId');
    const access = typeof courseId === 'string'
      ? await dependencies.firestore.doc(`students/${user.uid}/course_access/${courseId}`).get()
      : null;
    const expiresAt = access?.get('expiresAt');
    return {
      subscriptionId: item.id,
      courseId,
      status: item.get('status'),
      paidThrough: item.get('paidThrough') instanceof Timestamp
        ? item.get('paidThrough').toMillis()
        : null,
      accessActive: access?.get('active') === true && expiresAt instanceof Timestamp &&
        expiresAt.toMillis() > dependencies.now(),
    };
  }));
  return success(200, {
    subscriptions,
  });
}

function parseAmount(resource: Record<string, unknown>): { cents: number; currency: string } | null {
  const amount = resource.amount;
  if (!isRecord(amount)) return null;
  const raw = amount.total ?? amount.value;
  const currency = amount.currency ?? amount.currency_code;
  if (typeof raw !== 'string' || !/^\d{1,8}(?:\.\d{1,2})?$/.test(raw) || typeof currency !== 'string') return null;
  const [whole, fraction = ''] = raw.split('.');
  return { cents: Number(whole) * 100 + Number(fraction.padEnd(2, '0')), currency };
}

function paidThroughFromSale(resource: Record<string, unknown>): number | null {
  if (typeof resource.create_time !== 'string') return null;
  const paidAt = Date.parse(resource.create_time);
  if (!Number.isFinite(paidAt)) return null;
  const date = new Date(paidAt);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  const paidThrough = date.getTime();
  return Number.isSafeInteger(paidThrough) && paidThrough > paidAt ? paidThrough : null;
}

function eventTime(event: Record<string, unknown>): number | null {
  if (typeof event.create_time !== 'string') return null;
  const time = Date.parse(event.create_time);
  return Number.isFinite(time) ? time : null;
}

async function handleVerifiedWebhook(
  dependencies: SubscriptionDependencies,
  event: Record<string, unknown>,
): Promise<PayPalApiResponse> {
  const resource = event.resource;
  if (!isRecord(resource)) return success(400, { error: 'Evento de PayPal inválido.' });
  const eventId = event.id;
  if (typeof eventId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(eventId)) {
    return success(400, { error: 'Identificador de evento de PayPal inválido.' });
  }
  const eventsRef = dependencies.firestore.collection('sandbox_payment_events');
  const eventRef = eventsRef.doc(eventId);
  const priorEvent = await eventRef.get();
  if (priorEvent.exists) return success(200, { received: true, duplicate: true });

  const type = event.event_type;
  const occurredAt = eventTime(event);
  if (typeof type !== 'string' || occurredAt === null) {
    return success(400, { error: 'El evento de PayPal no contiene una fecha válida.' });
  }
  if (type === 'PAYMENT.SALE.COMPLETED') {
    const subscriptionId = resource.billing_agreement_id;
    const saleId = resource.id;
    const amount = parseAmount(resource);
    const paidThroughMs = paidThroughFromSale(resource);
    if (resource.state !== 'completed' || typeof subscriptionId !== 'string' ||
        typeof saleId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(saleId) ||
        !amount || amount.currency !== 'USD' || paidThroughMs === null) {
      return success(400, { error: 'El pago de PayPal no coincide con un cobro mensual completado.' });
    }
    const bindingRef = dependencies.firestore.doc(`sandbox_payment_subscriptions/${subscriptionId}`);
    const binding = await bindingRef.get();
    if (!binding.exists) throw new Error('No hay una compra pendiente vinculada a este pago.');
    const courseId = binding.get('courseId');
    const planId = binding.get('planId');
    const studentUid = binding.get('studentUid');
    const expectedCents = getSandboxCourseMonthlyCents(courseId);
    const plans = await dependencies.loadPlans();
    if (amount.cents !== expectedCents || plans.plans[courseId] !== planId) {
      return success(400, { error: 'El importe no coincide con la suscripción registrada.' });
    }
    const subscription = await getSubscription(subscriptionId, dependencies.environment, dependencies.fetcher);
    if (subscription.plan_id !== planId || subscription.custom_id !== binding.get('checkoutId')) {
      return success(400, { error: 'La suscripción de PayPal no coincide con la matrícula.' });
    }
    const accessRef = dependencies.firestore.doc(`students/${studentUid}/course_access/${courseId}`);
    const saleRef = dependencies.firestore.doc(`sandbox_payment_sales/${saleId}`);
    await dependencies.firestore.runTransaction(async transaction => {
      const [currentEvent, currentBinding, currentAccess, currentSale] = await transaction.getAll(
        eventRef, bindingRef, accessRef, saleRef,
      );
      if (currentEvent.exists) return;
      if (!currentBinding.exists || currentBinding.get('studentUid') !== studentUid ||
          currentBinding.get('courseId') !== courseId || currentBinding.get('planId') !== planId) {
        throw new Error('La suscripción cambió mientras se registraba el pago.');
      }
      if (currentSale.exists) throw new Error('La transacción de PayPal ya fue registrada.');
      const existingExpiry = currentAccess.exists && currentAccess.get('expiresAt') instanceof Timestamp
        ? currentAccess.get('expiresAt').toMillis()
        : 0;
      const currentAccessRequiresCode = currentAccess.get('requiresManualCode') === true &&
        currentAccess.get('manualCodeRedeemed') !== true;
      if (currentAccess.exists && !currentAccessRequiresCode &&
          (currentAccess.get('source') !== 'sandbox_paypal' ||
            currentAccess.get('paymentSubscriptionId') !== subscriptionId)) {
        throw new Error('La matrícula existente requiere conciliación.');
      }
      const nextExpiry = Math.max(existingExpiry, paidThroughMs);
      transaction.set(accessRef, {
        active: true,
        expiresAt: Timestamp.fromMillis(nextExpiry),
        source: 'sandbox_paypal',
        requiresManualCode: false,
        paymentSubscriptionId: subscriptionId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(bindingRef, {
        status: currentBinding.get('status') === 'cancelled' ? 'cancelled' : 'active',
        paidThrough: Timestamp.fromMillis(nextExpiry),
        lastPaidAt: Timestamp.fromMillis(occurredAt),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      transaction.create(saleRef, {
        eventId, subscriptionId, studentUid, courseId, planId, amountCents: amount.cents,
        currency: amount.currency, paidThrough: Timestamp.fromMillis(paidThroughMs),
        createdAt: FieldValue.serverTimestamp(),
      });
      transaction.create(eventRef, { eventType: type, processedAt: FieldValue.serverTimestamp() });
    });
    return success(200, { received: true });
  }

  const subscriptionId = resource.id;
  if (typeof subscriptionId !== 'string' || !/^I-[A-Za-z0-9-]{2,127}$/.test(subscriptionId)) {
    return success(200, { received: true, ignored: true });
  }
  const bindingRef = dependencies.firestore.doc(`sandbox_payment_subscriptions/${subscriptionId}`);
  await dependencies.firestore.runTransaction(async transaction => {
    const [currentEvent, binding] = await transaction.getAll(eventRef, bindingRef);
    if (currentEvent.exists) return;
    if (binding.exists && binding.get('status') === 'cancelled') {
      transaction.create(eventRef, { eventType: type, processedAt: FieldValue.serverTimestamp() });
      return;
    }
    if (binding.exists && type === 'BILLING.SUBSCRIPTION.CANCELLED') {
      transaction.set(bindingRef, {
        status: 'cancelled',
        lastSubscriptionEventAt: Timestamp.fromMillis(occurredAt),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      transaction.create(eventRef, { eventType: type, processedAt: FieldValue.serverTimestamp() });
      return;
    }
    const lastStatusEvent = binding?.get('lastSubscriptionEventAt');
    if (binding?.exists && lastStatusEvent instanceof Timestamp &&
        lastStatusEvent.toMillis() >= occurredAt) {
      transaction.create(eventRef, { eventType: type, processedAt: FieldValue.serverTimestamp() });
      return;
    }
    if (binding.exists && type === 'BILLING.SUBSCRIPTION.PAYMENT.FAILED' &&
        binding.get('lastPaidAt') instanceof Timestamp &&
        binding.get('lastPaidAt').toMillis() >= occurredAt) {
      transaction.create(eventRef, { eventType: type, processedAt: FieldValue.serverTimestamp() });
      return;
    } else if (binding.exists &&
        ['BILLING.SUBSCRIPTION.PAYMENT.FAILED', 'BILLING.SUBSCRIPTION.SUSPENDED'].includes(String(type))) {
      const paidThrough = binding.get('paidThrough');
      if (paidThrough instanceof Timestamp) {
        const expiryMs = paymentAccessExpiresAt(paidThrough.toMillis(), 'payment_failed');
        if (expiryMs !== null) {
          const accessRef = dependencies.firestore.doc(
            `students/${binding.get('studentUid')}/course_access/${binding.get('courseId')}`,
          );
          transaction.set(accessRef, {
            active: true,
            expiresAt: Timestamp.fromMillis(expiryMs),
            source: 'sandbox_paypal',
            requiresManualCode: false,
            paymentSubscriptionId: subscriptionId,
            updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        }
      }
      transaction.set(bindingRef, {
        status: 'payment_failed',
        lastSubscriptionEventAt: Timestamp.fromMillis(occurredAt),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    } else if (binding.exists && type === 'BILLING.SUBSCRIPTION.ACTIVATED') {
      transaction.set(bindingRef, {
        status: 'active',
        lastSubscriptionEventAt: Timestamp.fromMillis(occurredAt),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    transaction.create(eventRef, { eventType: type, processedAt: FieldValue.serverTimestamp() });
  });
  return success(200, { received: true });
}

export async function handlePayPalCourseSubscriptionRequest(
  request: PayPalApiRequest,
  overrides?: Partial<SubscriptionDependencies>,
): Promise<PayPalApiResponse> {
  try {
    const environment = overrides?.environment || process.env;
    assertEnabled(environment);
    const admin = overrides?.auth && overrides.firestore
      ? undefined
      : (await import('./paymentAdmin.ts')).getPaymentAdmin();
    const dependencies: SubscriptionDependencies = {
      environment,
      auth: overrides?.auth || admin!.auth,
      firestore: overrides?.firestore || admin!.firestore,
      fetcher: overrides?.fetcher || fetch,
      now: overrides?.now || Date.now,
      loadPlans: overrides?.loadPlans || defaultLoadPlans,
    };
    if (request.method !== 'POST') return success(405, { error: 'Method not allowed.' });
    if (request.action === 'prepare') {
      return await prepareCheckout(dependencies, request.authorization, request.body);
    }
    if (request.action === 'finalize') {
      return await finalizeCheckout(dependencies, request.authorization, request.body);
    }
    if (request.action === 'cancel') {
      return await cancelSubscription(dependencies, request.authorization, request.body);
    }
    if (request.action === 'list') {
      return await listSubscriptions(dependencies, request.authorization);
    }
    if (request.action === 'webhook') {
      const { verifySandboxWebhookSignature } = await import('./paypalSandboxWebhook.ts');
      await verifySandboxWebhookSignature(request.headers, request.body, dependencies.environment, dependencies.fetcher);
      if (!isRecord(request.body)) return success(400, { error: 'Evento de PayPal inválido.' });
      return await handleVerifiedWebhook(dependencies, request.body);
    }
    return success(400, { error: 'Acción de pago no reconocida.' });
  } catch (error) {
    return errorResponse(error);
  }
}
