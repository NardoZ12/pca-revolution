const PAYMENT_DISABLED_MESSAGE = 'Los pagos están temporalmente suspendidos.';

export interface PayPalOrderRequest {
  amount: number;
  currency?: string;
  concept: string;
  studentEmail: string;
  studentName: string;
  courseId?: string;
  plan?: string;
}

export interface PayPalOrderResponse {
  success: boolean;
  orderId: string;
  approvalUrl?: string;
  status: 'CREATED' | 'APPROVED' | 'COMPLETED';
  payerEmail?: string;
  invoiceId: string;
}

export interface RecordedPayment {
  transactionId: string;
  orderId?: string;
  payerId?: string;
  studentUid: string;
  studentEmail: string;
  studentName?: string;
  amount: number;
  currency: string;
  concept: string;
  status: 'COMPLETED' | 'APPROVED';
  gateway: 'paypal_js_sdk';
  createdAt?: unknown;
}

interface PayPalSdk {
  Buttons(options: Record<string, unknown>): {
    render(container: HTMLElement): Promise<void>;
  };
}

export async function loadPayPalSdk(): Promise<PayPalSdk> {
  throw new Error(PAYMENT_DISABLED_MESSAGE);
}

export async function createPayPalOrder(_orderData: PayPalOrderRequest): Promise<PayPalOrderResponse> {
  throw new Error(PAYMENT_DISABLED_MESSAGE);
}

export async function capturePayPalOrder(_orderId: string): Promise<{ success: boolean; transactionId: string }> {
  throw new Error(PAYMENT_DISABLED_MESSAGE);
}

export async function recordPaymentInDatabase(_payment: RecordedPayment): Promise<boolean> {
  throw new Error(PAYMENT_DISABLED_MESSAGE);
}
