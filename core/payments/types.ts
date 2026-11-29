export type PaymentProvider = 'mock' | 'razorpay' | 'cashfree' | 'stripe';

export interface PaymentConfig {
  provider: PaymentProvider;
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
  currency?: string; // Default 'INR'
  environment?: 'sandbox' | 'production';
}

export interface CreatePaymentOrderOptions {
  amount: number;       // In base units (e.g., INR ₹500 or USD $5.00)
  currency?: string;    // 'INR', 'USD', 'GBP', etc.
  orderId?: string;     // Internal entity ID (e.g., TKT-10023, ORD-5541)
  receipt?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  notes?: Record<string, string>;
  returnUrl?: string;
}

export interface PaymentOrderResult {
  gatewayOrderId: string;
  amount: number;
  currency: string;
  provider: PaymentProvider;
  keyId?: string;
  checkoutPayload: Record<string, any>; // Sent to frontend SDK/modal
}

export interface VerifyPaymentOptions {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
  payload?: any;
}

export interface WebhookEventResult {
  eventType: 'payment.success' | 'payment.failed' | 'refund.processed' | 'unknown';
  orderId?: string;
  paymentId?: string;
  amount?: number;
  rawPayload: any;
  verified: boolean;
}

export interface IPaymentGateway {
  readonly provider: PaymentProvider;
  createOrder(options: CreatePaymentOrderOptions): Promise<PaymentOrderResult>;
  verifyPayment(options: VerifyPaymentOptions): Promise<boolean>;
  parseWebhook(rawBody: string | Buffer, headers: Record<string, string>): Promise<WebhookEventResult>;
}
