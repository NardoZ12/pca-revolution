import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { applicationDefault, cert } from 'firebase-admin/app';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { resolveFirebaseConfig } from '../src/lib/firebaseConfig.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getPaymentAdminApp(): App {
  if (process.env.NODE_ENV === 'production' || process.env.PAYPAL_ENV !== 'sandbox' ||
      process.env.PAYPAL_SUBSCRIPTIONS_READY !== 'true' ||
      !/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || '') ||
      !/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) {
    throw new Error('Las suscripciones PayPal solo están habilitadas en emuladores locales Sandbox.');
  }
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const selectedConfig = resolveFirebaseConfig(
    firebaseConfig,
    process.env.VITE_FIREBASE_CONFIG_JSON,
    process.env.VERCEL_ENV === 'preview',
  );
  if (!projectId?.startsWith('demo-') || projectId !== selectedConfig.projectId) {
    throw new Error('El proyecto de pago debe coincidir con el proyecto Firebase demo.');
  }
  const existing = getApps().find(app => app.name === 'pca-payment-admin');
  if (existing) {
    if (existing.options.projectId !== projectId) throw new Error('Proyecto administrativo de pagos incorrecto.');
    return existing;
  }
  const rawAccount = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
  let credential = applicationDefault();
  if (rawAccount) {
    const account: unknown = JSON.parse(rawAccount);
    if (!isRecord(account) || account.project_id !== projectId ||
        typeof account.client_email !== 'string' || typeof account.private_key !== 'string') {
      throw new Error('Configuración administrativa de Firebase inválida.');
    }
    credential = cert({
      projectId,
      clientEmail: account.client_email,
      privateKey: account.private_key,
    });
  }
  return initializeApp({ projectId, credential }, 'pca-payment-admin');
}

export function getPaymentAdmin(): { auth: Auth; firestore: Firestore } {
  const app = getPaymentAdminApp();
  return { auth: getAuth(app), firestore: getFirestore(app) };
}
