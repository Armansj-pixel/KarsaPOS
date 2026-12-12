export type BorderPayMode = 'sandbox' | 'live' | 'unconfigured';

export type BorderPayStatus = 'pending' | 'paid' | 'expired' | 'failed';

export interface QrisCreateInput {
  referenceId: string;
  amount: number;
  customerName?: string;
}

export interface QrisTransactionView {
  referenceId: string;
  status: BorderPayStatus;
  amount: number;
  customerPays: number;
  merchantReceives: number;
  fee: number;
  qrString: string;
  payUrl: string | null;
  expiresAt: string | null;
  mode: BorderPayMode;
}

const REFERENCE_ID_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

export function isValidReferenceId(referenceId: string): boolean {
  return typeof referenceId === 'string' && REFERENCE_ID_REGEX.test(referenceId);
}

export function generateQrisReferenceId(now = Date.now(), randomSuffix?: string): string {
  const suffix = (randomSuffix ?? Math.random().toString(36).slice(2, 8))
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 8) || '0000';
  return `KPOS-${now}-${suffix}`.slice(0, 64);
}

export function validateQrisAmount(amount: unknown): number | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  const rounded = Math.round(amount);
  if (rounded < 100 || rounded > 100_000_000) return null;
  return rounded;
}

export function detectBorderPayMode(apiKey: string | undefined | null): BorderPayMode {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) return 'unconfigured';
  if (trimmed.startsWith('bp_test_')) return 'sandbox';
  return 'live';
}

export function sanitizeHttpsUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeBorderPayStatus(raw: unknown): BorderPayStatus {
  if (raw === 'paid' || raw === 'expired' || raw === 'failed' || raw === 'pending') {
    return raw;
  }
  return 'pending';
}

export function parseBorderPayCreateResponse(
  payload: Record<string, unknown>,
  fallbackReferenceId: string,
  fallbackAmount: number,
  mode: BorderPayMode
): QrisTransactionView {
  const rawRef = typeof payload.reference_id === 'string' && isValidReferenceId(payload.reference_id)
    ? payload.reference_id
    : fallbackReferenceId;

  const amount = typeof payload.amount === 'number' && Number.isFinite(payload.amount)
    ? Math.round(payload.amount)
    : fallbackAmount;

  const customerPays = typeof payload.customer_pays === 'number' && Number.isFinite(payload.customer_pays)
    ? Math.round(payload.customer_pays)
    : amount;

  const merchantReceives = typeof payload.merchant_receives === 'number' && Number.isFinite(payload.merchant_receives)
    ? Math.round(payload.merchant_receives)
    : amount;

  const fee = typeof payload.fee === 'number' && Number.isFinite(payload.fee)
    ? Math.round(payload.fee)
    : 0;

  return {
    referenceId: rawRef,
    status: normalizeBorderPayStatus(payload.status),
    amount,
    customerPays,
    merchantReceives,
    fee,
    qrString: typeof payload.qr_string === 'string' ? payload.qr_string : '',
    payUrl: sanitizeHttpsUrl(payload.pay_url),
    expiresAt: typeof payload.expires_at === 'string' ? payload.expires_at : null,
    mode,
  };
}
