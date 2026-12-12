import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Timestamp } from 'firebase-admin/firestore';
import { handlePayPalCourseSubscriptionRequest } from '../server/paypalCourseSubscriptions.ts';

const user = {
  uid: 'student-1',
  email: 'student@example.test',
  email_verified: true,
};

function authFor(identity = user) {
  return {
    verifyIdToken: async token => {
      assert.equal(token, 'valid-token');
      return identity;
    },
    getUser: async uid => ({
      uid,
      email: identity.email,
      emailVerified: true,
      disabled: false,
    }),
  };
}

function request(action, body = {}) {
  return {
    method: 'POST',
    action,
    body,
    authorization: 'Bearer valid-token',
    headers: new Headers(),
  };
}

function memoryFirestore(seed = {}) {
  const documents = new Map(Object.entries(seed));
  const snapshot = path => {
    const data = documents.get(path);
    return {
      exists: data !== undefined,
      get: key => data?.[key],
    };
  };
  const doc = path => ({
    get: async () => snapshot(path),
    create: async data => {
      if (documents.has(path)) throw new Error('Already exists');
      documents.set(path, data);
    },
    update: async data => documents.set(path, { ...documents.get(path), ...data }),
    path,
  });
  return {
    documents,
    doc,
    collection: name => ({ doc: id => doc(`${name}/${id}`) }),
    runTransaction: async callback => callback({
      getAll: async (...refs) => refs.map(ref => snapshot(ref.path)),
      create: (ref, data) => documents.set(ref.path, data),
      set: (ref, data, options) => documents.set(ref.path, options?.merge
        ? { ...documents.get(ref.path), ...data }
        : data),
      update: (ref, data) => documents.set(ref.path, { ...documents.get(ref.path), ...data }),
    }),
  };
}

test('checkout suspenso no contacta PayPal ni activa una matrícula', async () => {
  let fetchCalls = 0;
  const result = await handlePayPalCourseSubscriptionRequest(request('prepare', { courseId: 'english' }), {
    environment: { PAYPAL_ENV: 'sandbox', PAYPAL_SUBSCRIPTIONS_READY: 'false' },
    fetcher: async () => { fetchCalls++; throw new Error('No debe contactar PayPal'); },
  });

  assert.equal(result.status, 503);
  assert.equal(fetchCalls, 0);
});

test('la lista de suscripciones se limita al usuario autenticado y marca el acceso vencido', async () => {
  const future = Timestamp.fromMillis(Date.now() + 60_000);
  const expired = Timestamp.fromMillis(Date.now() - 60_000);
  const records = [
    { id: 'I-active', studentUid: user.uid, courseId: 'english', status: 'active', paidThrough: future },
    { id: 'I-expired', studentUid: user.uid, courseId: 'hotel', status: 'cancelled', paidThrough: expired },
    { id: 'I-other', studentUid: 'student-2', courseId: 'english', status: 'active', paidThrough: future },
  ];
  const firestore = {
    collection: name => {
      assert.equal(name, 'sandbox_payment_subscriptions');
      return {
        where: (field, operator, value) => {
          assert.deepEqual([field, operator, value], ['studentUid', '==', user.uid]);
          return {
            get: async () => ({ docs: records.filter(item => item.studentUid === value).map(item => ({
              id: item.id,
              get: key => item[key],
            })) }),
          };
        },
      };
    },
    doc: path => ({
      get: async () => {
        if (path.startsWith(`students/${user.uid}/course_access/`)) {
          const access = path.endsWith('/english')
            ? { active: true, expiresAt: future }
            : { active: true, expiresAt: expired };
          return { get: key => access[key] };
        }
        const record = records.find(item => `sandbox_payment_subscriptions/${item.id}` === path);
        return { get: key => record?.[key] };
      },
    }),
  };

  const result = await handlePayPalCourseSubscriptionRequest(request('list'), {
    environment: { PAYPAL_ENV: 'sandbox', PAYPAL_SUBSCRIPTIONS_READY: 'true' },
    auth: authFor(),
    firestore,
    now: Date.now,
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.subscriptions.map(item => item.subscriptionId), ['I-active', 'I-expired']);
  assert.equal(result.body.subscriptions[0].accessActive, true);
  assert.equal(result.body.subscriptions[1].accessActive, false);
});

test('no permite cancelar una suscripción ajena ni contacta PayPal', async () => {
  let fetchCalls = 0;
  const firestore = {
    doc: path => {
      assert.equal(path, 'sandbox_payment_subscriptions/I-foreign');
      return { get: async () => ({ exists: true, get: key => key === 'studentUid' ? 'student-2' : undefined }) };
    },
  };
  const result = await handlePayPalCourseSubscriptionRequest(
    request('cancel', { subscriptionId: 'I-foreign' }),
    {
      environment: { PAYPAL_ENV: 'sandbox', PAYPAL_SUBSCRIPTIONS_READY: 'true' },
      auth: authFor(),
      firestore,
      fetcher: async () => { fetchCalls++; throw new Error('No debe contactar PayPal'); },
    },
  );

  assert.equal(result.status, 404);
  assert.equal(fetchCalls, 0);
});

test('un webhook de cobro retrasado no reactiva una suscripción cancelada y libera acceso marcado', async () => {
  const courseId = 'ingles-bilingue-caribe';
  const subscriptionId = 'I-subscription1';
  const checkoutId = 'checkout-id-1234567890';
  const planId = 'P-plan123';
  const paidAt = '2026-07-01T10:00:00.000Z';
  const cancelledAt = Timestamp.fromDate(new Date('2026-07-02T10:00:00.000Z'));
  const firestore = memoryFirestore({
    [`sandbox_payment_subscriptions/${subscriptionId}`]: {
      checkoutId,
      studentUid: user.uid,
      courseId,
      planId,
      status: 'cancelled',
      lastSubscriptionEventAt: cancelledAt,
    },
    [`students/${user.uid}/course_access/${courseId}`]: {
      active: true,
      source: 'manual_code',
      requiresManualCode: true,
      manualCodeRedeemed: false,
    },
  });
  const fetcher = async url => {
    if (url.endsWith('/v1/oauth2/token')) {
      return Response.json({ access_token: 'sandbox-token' });
    }
    if (url.endsWith('/v1/notifications/verify-webhook-signature')) {
      return Response.json({ verification_status: 'SUCCESS' });
    }
    if (url.endsWith(`/v1/billing/subscriptions/${subscriptionId}`)) {
      return Response.json({ id: subscriptionId, plan_id: planId, custom_id: checkoutId });
    }
    throw new Error(`Unexpected PayPal request: ${url}`);
  };
  const event = {
    id: 'event-sale-delayed',
    event_type: 'PAYMENT.SALE.COMPLETED',
    create_time: paidAt,
    resource: {
      id: 'sale-delayed',
      billing_agreement_id: subscriptionId,
      state: 'completed',
      create_time: paidAt,
      amount: { total: '34.98', currency: 'USD' },
    },
  };
  const headers = new Headers({
    'paypal-auth-algo': 'SHA256withRSA',
    'paypal-cert-url': 'https://api.paypal.com/cert',
    'paypal-transmission-id': 'transmission-1',
    'paypal-transmission-sig': 'signature-1',
    'paypal-transmission-time': paidAt,
  });

  const result = await handlePayPalCourseSubscriptionRequest({
    ...request('webhook', event),
    headers,
  }, {
    environment: {
      PAYPAL_ENV: 'sandbox',
      PAYPAL_SUBSCRIPTIONS_READY: 'true',
      PAYPAL_CLIENT_ID: 'sandbox-client',
      PAYPAL_SECRET: 'sandbox-secret',
      PAYPAL_SANDBOX_WEBHOOK_ID: 'webhook-1',
    },
    auth: authFor(),
    firestore,
    fetcher,
    loadPlans: async () => ({ productId: 'PROD-academy', plans: { [courseId]: planId } }),
  });

  assert.equal(result.status, 200);
  assert.equal(firestore.documents.get(`sandbox_payment_subscriptions/${subscriptionId}`).status, 'cancelled');
  const access = firestore.documents.get(`students/${user.uid}/course_access/${courseId}`);
  assert.equal(access.active, true);
  assert.equal(access.paymentSubscriptionId, subscriptionId);
  assert.equal(access.expiresAt.toMillis(), Date.parse('2026-08-01T10:00:00.000Z'));
  assert.equal(access.requiresManualCode, false);
});
