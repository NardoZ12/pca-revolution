const GRACE_PERIOD_MS = 5 * 24 * 60 * 60 * 1000;

export type PaymentAccessState = 'active' | 'payment_failed' | 'cancelled' | 'revoked';

export function paymentAccessExpiresAt(paidThroughMs: number | null, state: PaymentAccessState): number | null {
  if (!['active', 'payment_failed', 'cancelled', 'revoked'].includes(state)) {
    throw new Error('El estado de la suscripción no es válido.');
  }
  if (paidThroughMs === null) return null;
  if (!Number.isSafeInteger(paidThroughMs) || paidThroughMs <= 0 ||
      paidThroughMs + GRACE_PERIOD_MS > 8640000000000000) {
    throw new Error('La fecha de pago verificado no es válida.');
  }
  if (state === 'revoked') return null;
  return paidThroughMs + (state === 'payment_failed' ? GRACE_PERIOD_MS : 0);
}
