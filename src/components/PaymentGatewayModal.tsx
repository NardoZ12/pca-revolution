import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { StudentProfile } from '../lib/firebase.ts';
import { auth, getStudentProfile } from '../lib/firebase.ts';
import { getAllCourses } from '../data/coursesData.ts';

interface PaymentGatewayModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetPlanOrCourse?: string | null;
  onSuccess: (student: StudentProfile) => void;
}

interface Checkout {
  checkoutId: string;
  planId: string;
  clientId: string;
  courseId: string;
  courseTitle: string;
  amount: string;
  currency: string;
}

interface Subscription {
  subscriptionId: string;
  courseId: string;
  status: string;
  paidThrough: number | null;
  accessActive: boolean;
}

interface PayPalButtons {
  render: (container: HTMLElement) => Promise<void>;
}

interface PayPalSdk {
  Buttons: (options: {
    style: { shape: string; color: string; layout: string; label: string };
    createSubscription: (_data: unknown, actions: {
      subscription: { create: (input: Record<string, unknown>) => Promise<string> };
    }) => Promise<string>;
    onApprove: (data: { subscriptionID?: string }) => Promise<void>;
    onError: (error: unknown) => void;
  }) => PayPalButtons;
}

declare global {
  interface Window {
    paypal?: PayPalSdk;
  }
}

const subscriptionsEnabled = import.meta.env.VITE_ENABLE_PAYPAL_SUBSCRIPTIONS === 'true';

async function subscriptionRequest<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sesión con una cuenta de estudiante para continuar.');
  const token = await user.getIdToken();
  const response = await fetch('/api/paypal/course-subscription', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action, ...body }),
  });
  const result: unknown = await response.json();
  if (typeof result !== 'object' || result === null) {
    throw new Error('No se pudo completar la solicitud de suscripción.');
  }
  if ('error' in result && typeof result.error === 'string') throw new Error(result.error);
  if (!response.ok || !('checkoutId' in result) && !('subscriptions' in result) && !('status' in result)) {
    throw new Error('No se pudo completar la solicitud de suscripción.');
  }
  return result as T;
}

export const PaymentGatewayModal: React.FC<PaymentGatewayModalProps> = ({
  isOpen,
  onClose,
  targetPlanOrCourse,
  onSuccess,
}) => {
  const buttonContainer = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(onSuccess);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const course = useMemo(() => getAllCourses().find(item =>
    item.id === targetPlanOrCourse || item.title === targetPlanOrCourse,
  ), [targetPlanOrCourse]);

  useEffect(() => { onSuccessRef.current = onSuccess; }, [onSuccess]);

  useEffect(() => {
    if (!isOpen || !subscriptionsEnabled || !auth.currentUser) return;
    let active = true;
    subscriptionRequest<{ subscriptions: Subscription[] }>('list')
      .then(result => { if (active) setSubscriptions(result.subscriptions); })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las suscripciones.');
      });
    return () => { active = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!checkout || !buttonContainer.current) return;
    let active = true;
    let buttons: PayPalButtons | null = null;
    let script: HTMLScriptElement | null = null;

    const showButtons = () => {
      if (!active || !window.paypal || !buttonContainer.current) return;
      buttons = window.paypal.Buttons({
        style: { shape: 'pill', color: 'gold', layout: 'vertical', label: 'subscribe' },
        createSubscription: (_data, actions) => actions.subscription.create({
          plan_id: checkout.planId,
          custom_id: checkout.checkoutId,
          subscriber: { email_address: auth.currentUser?.email || undefined },
        }),
        onApprove: async data => {
          if (!data.subscriptionID) {
            setError('PayPal no devolvió el identificador de la suscripción.');
            return;
          }
          setBusy(true);
          setError('');
          try {
            await subscriptionRequest('finalize', {
              checkoutId: checkout.checkoutId,
              subscriptionId: data.subscriptionID,
            });
            setMessage('Suscripción aprobada. Esperando la confirmación segura del primer pago…');
            for (let attempt = 0; attempt < 20 && active; attempt++) {
              await new Promise(resolve => window.setTimeout(resolve, 3000));
              const result = await subscriptionRequest<{ subscriptions: Subscription[] }>('list');
              if (!active) return;
              setSubscriptions(result.subscriptions);
              const confirmed = result.subscriptions.some(item =>
                item.subscriptionId === data.subscriptionID && item.accessActive,
              );
              if (confirmed) {
                const profile = auth.currentUser ? await getStudentProfile(auth.currentUser.uid) : null;
                if (!profile) throw new Error('No se encontró el perfil de estudiante para activar el acceso.');
                onSuccessRef.current(profile);
                return;
              }
            }
            if (active) setMessage('La suscripción quedó pendiente de confirmación. El acceso se habilitará al recibir el evento verificado de PayPal.');
          } catch (reason) {
            if (active) setError(reason instanceof Error ? reason.message : 'No se pudo confirmar el pago.');
          } finally {
            if (active) setBusy(false);
          }
        },
        onError: reason => {
          if (active) setError(reason instanceof Error ? reason.message : 'PayPal no pudo iniciar el checkout.');
        },
      });
      void buttons.render(buttonContainer.current).catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los botones de PayPal.');
      });
    };

    if (window.paypal) {
      showButtons();
    } else {
      script = document.createElement('script');
      script.id = 'paypal-course-subscription-sdk';
      script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(checkout.clientId)}&vault=true&intent=subscription`;
      script.onload = showButtons;
      script.onerror = () => { if (active) setError('No se pudo cargar el checkout de PayPal.'); };
      document.head.appendChild(script);
    }

    return () => {
      active = false;
      if (buttons && buttonContainer.current) buttonContainer.current.replaceChildren();
      if (script?.parentNode) script.parentNode.removeChild(script);
      if (window.paypal && script) delete window.paypal;
    };
  }, [checkout]);

  const startCheckout = async () => {
    if (!course) {
      setError('Selecciona un curso individual del catálogo. Las membresías aún no están disponibles para pago.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await subscriptionRequest<Checkout>('prepare', { courseId: course.id });
      setCheckout(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo preparar el checkout.');
    } finally {
      setBusy(false);
    }
  };

  const cancelSubscription = async (subscriptionId: string) => {
    setBusy(true);
    setError('');
    try {
      await subscriptionRequest('cancel', { subscriptionId });
      setSubscriptions(current => current.map(item =>
        item.subscriptionId === subscriptionId ? { ...item, status: 'cancelled' } : item,
      ));
      setMessage('Suscripción cancelada. El acceso se conserva hasta el final del período pagado.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cancelar la suscripción.');
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="payment-title" className="liquid-glass-deep my-6 w-full max-w-lg rounded-3xl border border-cyan-500/30 p-6 text-white">
        <h2 id="payment-title" className="text-xl font-bold">
          {subscriptionsEnabled ? 'Suscripción mensual de curso' : 'Pagos temporalmente suspendidos'}
        </h2>
        {!subscriptionsEnabled ? (
          <p className="mt-3 text-sm text-slate-300">
            El checkout permanece desactivado hasta completar la configuración y las pruebas de seguridad. No se realizará ningún cobro.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-slate-300">
              {course ? `Curso seleccionado: ${course.title}. El importe mensual se confirmará antes de pagar.` : 'Elige un curso individual del catálogo para continuar. Las membresías no están configuradas.'}
            </p>
            {!auth.currentUser && <p className="mt-3 text-sm text-amber-200">Inicia sesión con una cuenta cuyo correo esté verificado para comprar.</p>}
            {auth.currentUser && !checkout && (
              <button type="button" disabled={busy || !course} onClick={() => void startCheckout()} className="mt-5 rounded-full bg-cyan-500 px-5 py-2 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? 'Preparando…' : 'Continuar al pago mensual'}
              </button>
            )}
            {checkout && (
              <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="font-semibold">{checkout.courseTitle}</p>
                <p className="mt-1 text-sm text-slate-300">${checkout.amount} {checkout.currency} / mes</p>
                <div ref={buttonContainer} className="mt-4 min-h-12" />
              </div>
            )}
            {subscriptions.length > 0 && (
              <section className="mt-6 border-t border-white/10 pt-4">
                <h3 className="font-semibold">Tus suscripciones</h3>
                <ul className="mt-2 space-y-3 text-sm">
                  {subscriptions.map(item => (
                    <li key={item.subscriptionId} className="flex items-center justify-between gap-3">
                      <span>{getAllCourses().find(entry => entry.id === item.courseId)?.title || item.courseId} — {item.status}</span>
                      {['active', 'pending', 'payment_failed'].includes(item.status) && (
                        <button type="button" disabled={busy} onClick={() => void cancelSubscription(item.subscriptionId)} className="shrink-0 text-rose-300 underline disabled:opacity-50">
                          Cancelar
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {message && <p role="status" className="mt-4 text-sm text-emerald-200">{message}</p>}
            {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
          </>
        )}
        <button type="button" onClick={onClose} className="mt-5 rounded-full border border-cyan-500/40 px-5 py-2 text-sm font-bold text-cyan-300 hover:bg-cyan-500/10">
          Cerrar
        </button>
      </div>
    </div>
  );
};
