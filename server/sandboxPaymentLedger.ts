import type { Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getSandboxCourseMonthlyCents } from './paypalSandboxPlans.ts';

export interface VerifiedSandboxPayment {
  eventId: string;
  saleId: string;
  subscriptionId: string;
  studentUid: string;
  courseId: string;
  planId: string;
  amountCents: number;
  currency: 'USD';
  paidThroughMs: number;
}

function assertTestEnvironment(auth: Auth): void {
  const localHost = (value: string | undefined) => /^(localhost|127\.0\.0\.1):\d+$/.test(value || '');
  if (process.env.NODE_ENV === 'production' || process.env.PAYPAL_ENV !== 'sandbox' ||
      !auth.app.options.projectId?.startsWith('demo-') ||
      !localHost(process.env.FIREBASE_AUTH_EMULATOR_HOST) ||
      !localHost(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error('El registro de pagos solo está disponible en emuladores locales de prueba.');
  }
}

// Only a trusted verifier may supply this data; this test-only function is not an HTTP endpoint.
export async function recordVerifiedSandboxCoursePayment(
  auth: Auth,
  payment: VerifiedSandboxPayment,
): Promise<'recorded' | 'duplicate'> {
  assertTestEnvironment(auth);
  const safeId = (value: unknown) =>
    typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
  if (!safeId(payment.eventId) || !safeId(payment.saleId) || !safeId(payment.subscriptionId) ||
      !safeId(payment.studentUid) || !safeId(payment.courseId) || !/^P-[A-Za-z0-9]{1,125}$/.test(payment.planId) ||
      payment.currency !== 'USD' || !Number.isSafeInteger(payment.paidThroughMs) ||
      payment.paidThroughMs <= 0 || payment.paidThroughMs > 253402300799999) {
    throw new Error('Los datos del pago verificado no son válidos.');
  }
  if (payment.amountCents !== getSandboxCourseMonthlyCents(payment.courseId)) {
    throw new Error('El importe del pago no coincide con el curso.');
  }
  const student = await auth.getUser(payment.studentUid);
  if (student.disabled || !student.email || !student.emailVerified) {
    throw new Error('El estudiante debe tener una cuenta activa con correo verificado.');
  }

  const db = getFirestore(auth.app);
  const bindingRef = db.doc(`sandbox_payment_subscriptions/${payment.subscriptionId}`);
  const courseRef = db.doc(`courses/${payment.courseId}`);
  const accessRef = db.doc(`students/${payment.studentUid}/course_access/${payment.courseId}`);
  const saleRef = db.doc(`sandbox_payment_sales/${payment.saleId}`);
  const eventRef = db.doc(`sandbox_payment_events/${payment.eventId}`);

  return db.runTransaction(async transaction => {
    const [binding, course, access, sale, event] = await transaction.getAll(
      bindingRef, courseRef, accessRef, saleRef, eventRef,
    );
    if (!binding.exists || binding.get('studentUid') !== payment.studentUid ||
        binding.get('courseId') !== payment.courseId || binding.get('planId') !== payment.planId) {
      throw new Error('La suscripción no coincide con la matrícula autorizada.');
    }
    if (!course.exists || course.get('status') !== 'published') {
      throw new Error('El curso debe estar publicado.');
    }
    if (event.exists && (event.get('saleId') !== payment.saleId ||
        event.get('subscriptionId') !== payment.subscriptionId)) {
      throw new Error('El evento de pago ya está asociado a otra transacción.');
    }
    if (sale.exists) {
      if (sale.get('subscriptionId') !== payment.subscriptionId || sale.get('studentUid') !== payment.studentUid ||
          sale.get('courseId') !== payment.courseId || sale.get('planId') !== payment.planId ||
          sale.get('amountCents') !== payment.amountCents || sale.get('currency') !== payment.currency ||
          sale.get('paidThroughMs') !== payment.paidThroughMs) {
        throw new Error('La transacción de pago ya está asociada a otros datos.');
      }
      if (!event.exists) {
        transaction.create(eventRef, {
          saleId: payment.saleId, subscriptionId: payment.subscriptionId, createdAt: FieldValue.serverTimestamp(),
        });
      }
      return 'duplicate';
    }
    if (event.exists) throw new Error('El evento ya existe sin su transacción de pago.');
    const accessRequiresCode = access.get('requiresManualCode') === true &&
      access.get('manualCodeRedeemed') !== true;
    if (access.exists && !accessRequiresCode &&
        (access.get('source') !== 'sandbox_paypal' ||
          access.get('paymentSubscriptionId') !== payment.subscriptionId ||
          access.get('active') !== true || !(access.get('expiresAt') instanceof Timestamp))) {
      throw new Error('La matrícula existente requiere conciliación antes de registrar el pago.');
    }
    const existingExpiry = access.exists && access.get('expiresAt') instanceof Timestamp
      ? access.get('expiresAt').toMillis()
      : 0;
    transaction.set(accessRef, {
      active: true,
      expiresAt: Timestamp.fromMillis(Math.max(existingExpiry, payment.paidThroughMs)),
      source: 'sandbox_paypal',
      requiresManualCode: false,
      paymentSubscriptionId: payment.subscriptionId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.create(saleRef, {
      subscriptionId: payment.subscriptionId, studentUid: payment.studentUid, courseId: payment.courseId,
      planId: payment.planId, amountCents: payment.amountCents, currency: payment.currency,
      paidThroughMs: payment.paidThroughMs, createdAt: FieldValue.serverTimestamp(),
    });
    transaction.create(eventRef, {
      saleId: payment.saleId, subscriptionId: payment.subscriptionId, createdAt: FieldValue.serverTimestamp(),
    });
    return 'recorded';
  });
}
