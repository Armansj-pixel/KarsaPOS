import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';

const BORDERPAY_BASE_URL = 'https://borderpay.id/api/v1';
const REFERENCE_ID_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

type BorderPayMode = 'sandbox' | 'live' | 'unconfigured';
type BorderPayStatus = 'pending' | 'paid' | 'expired' | 'failed';

const paymentStatusCache = new Map<string, { status: BorderPayStatus; updatedAt: number }>();

function setCachedStatus(referenceId: string, status: BorderPayStatus): void {
  if (paymentStatusCache.size >= 500) {
    const oldestKey = paymentStatusCache.keys().next().value;
    if (oldestKey) paymentStatusCache.delete(oldestKey);
  }
  paymentStatusCache.set(referenceId, { status, updatedAt: Date.now() });
}

function getBorderPayApiKey(): string {
  return (process.env.BORDERPAY_API_KEY || '').trim();
}

function detectMode(apiKey: string): BorderPayMode {
  if (!apiKey) return 'unconfigured';
  return apiKey.startsWith('bp_test_') ? 'sandbox' : 'live';
}

function isValidReferenceId(referenceId: string): boolean {
  return typeof referenceId === 'string' && REFERENCE_ID_REGEX.test(referenceId);
}

function validateAmount(amount: unknown): number | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  const rounded = Math.round(amount);
  if (rounded < 100 || rounded > 100_000_000) return null;
  return rounded;
}

function sanitizeHttpsUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeStatus(raw: unknown): BorderPayStatus {
  if (raw === 'paid' || raw === 'expired' || raw === 'failed' || raw === 'pending') {
    return raw;
  }
  return 'pending';
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function fetchBorderPayJson(
  endpointPath: string,
  options: { method: 'GET' | 'POST'; apiKey: string; body?: Record<string, unknown> }
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const url = `${BORDERPAY_BASE_URL}${endpointPath}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.apiKey}`,
    Accept: 'application/json',
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const upstreamRes = await fetch(url, {
    method: options.method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });

  const text = await upstreamRes.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      const jsonVal: unknown = JSON.parse(text);
      if (jsonVal && typeof jsonVal === 'object' && !Array.isArray(jsonVal)) {
        parsed = jsonVal as Record<string, unknown>;
      }
    } catch {
      parsed = { message: text.slice(0, 200) };
    }
  }

  return {
    ok: upstreamRes.ok,
    status: upstreamRes.status,
    data: parsed,
  };
}

function extractErrorMessage(data: Record<string, unknown>, fallback: string): string {
  if (typeof data.message === 'string' && data.message.trim()) return data.message.trim();
  if (typeof data.error === 'string' && data.error.trim()) return data.error.trim();
  return fallback;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

app.get('/api/qris/config', (_req: Request, res: Response) => {
  const apiKey = getBorderPayApiKey();
  const mode = detectMode(apiKey);
  res.json({
    configured: mode !== 'unconfigured',
    mode,
  });
});

app.post('/api/qris/create', async (req: Request, res: Response) => {
  const apiKey = getBorderPayApiKey();
  const mode = detectMode(apiKey);
  if (mode === 'unconfigured') {
    res.status(503).json({
      code: 'MISSING_API_KEY',
      error: 'BORDERPAY_API_KEY belum dikonfigurasi pada server Environment Variables.',
    });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const rawRef = typeof body.referenceId === 'string' ? body.referenceId.trim() : '';
  if (!isValidReferenceId(rawRef)) {
    res.status(400).json({ error: 'Format referenceId tidak valid.' });
    return;
  }

  const validAmount = validateAmount(body.amount);
  if (validAmount === null) {
    res.status(400).json({ error: 'Nominal pembayaran QRIS tidak valid (min Rp 100).' });
    return;
  }

  const customerName =
    typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : '';

  const payload: Record<string, unknown> = {
    reference_id: rawRef,
    amount: validAmount,
    method: 'qris',
  };
  if (customerName) {
    payload.customer = { name: customerName };
  }

  try {
    const result = await fetchBorderPayJson('/payments', {
      method: 'POST',
      apiKey,
      body: payload,
    });

    if (!result.ok) {
      res.status(result.status >= 400 && result.status < 600 ? result.status : 502).json({
        error: extractErrorMessage(result.data, 'Gagal membuat transaksi QRIS di BorderPay.'),
      });
      return;
    }

    const d = result.data;
    const referenceId =
      typeof d.reference_id === 'string' && isValidReferenceId(d.reference_id)
        ? d.reference_id
        : rawRef;
    const status = normalizeStatus(d.status);
    setCachedStatus(referenceId, status);

    res.json({
      referenceId,
      status,
      amount: typeof d.amount === 'number' && Number.isFinite(d.amount) ? Math.round(d.amount) : validAmount,
      customerPays:
        typeof d.customer_pays === 'number' && Number.isFinite(d.customer_pays)
          ? Math.round(d.customer_pays)
          : validAmount,
      merchantReceives:
        typeof d.merchant_receives === 'number' && Number.isFinite(d.merchant_receives)
          ? Math.round(d.merchant_receives)
          : validAmount,
      fee: typeof d.fee === 'number' && Number.isFinite(d.fee) ? Math.round(d.fee) : 0,
      qrString: typeof d.qr_string === 'string' ? d.qr_string : '',
      payUrl: sanitizeHttpsUrl(d.pay_url),
      expiresAt: typeof d.expires_at === 'string' ? d.expires_at : null,
      mode,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi ke BorderPay gagal.';
    res.status(502).json({ error: `Gagal menghubungi BorderPay: ${msg}` });
  }
});

app.get('/api/qris/status/:referenceId', async (req: Request, res: Response) => {
  const apiKey = getBorderPayApiKey();
  if (!apiKey) {
    res.status(503).json({
      code: 'MISSING_API_KEY',
      error: 'BORDERPAY_API_KEY belum dikonfigurasi pada server Environment Variables.',
    });
    return;
  }

  const referenceId = String(req.params.referenceId || '').trim();
  if (!isValidReferenceId(referenceId)) {
    res.status(400).json({ error: 'Format referenceId tidak valid.' });
    return;
  }

  const cached = paymentStatusCache.get(referenceId);
  if (cached && cached.status === 'paid') {
    res.json({ referenceId, status: 'paid' as BorderPayStatus });
    return;
  }

  try {
    const result = await fetchBorderPayJson(`/payments/${encodeURIComponent(referenceId)}`, {
      method: 'GET',
      apiKey,
    });

    if (!result.ok) {
      res.status(result.status >= 400 && result.status < 600 ? result.status : 502).json({
        error: extractErrorMessage(result.data, 'Gagal memeriksa status QRIS.'),
      });
      return;
    }

    const status = normalizeStatus(result.data.status);
    setCachedStatus(referenceId, status);
    res.json({
      referenceId,
      status,
      amount: typeof result.data.amount === 'number' ? Math.round(result.data.amount) : undefined,
      expiresAt: typeof result.data.expires_at === 'string' ? result.data.expires_at : null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi ke BorderPay gagal.';
    res.status(502).json({ error: `Gagal memeriksa status BorderPay: ${msg}` });
  }
});

app.post('/api/qris/simulate/:referenceId', async (req: Request, res: Response) => {
  const apiKey = getBorderPayApiKey();
  const mode = detectMode(apiKey);
  if (mode === 'unconfigured') {
    res.status(503).json({
      code: 'MISSING_API_KEY',
      error: 'BORDERPAY_API_KEY belum dikonfigurasi pada server Environment Variables.',
    });
    return;
  }
  if (mode !== 'sandbox') {
    res.status(403).json({
      error: 'Simulasi pembayaran hanya tersedia dalam mode Sandbox (bp_test_...).',
    });
    return;
  }

  const referenceId = String(req.params.referenceId || '').trim();
  if (!isValidReferenceId(referenceId)) {
    res.status(400).json({ error: 'Format referenceId tidak valid.' });
    return;
  }

  try {
    const result = await fetchBorderPayJson(
      `/payments/${encodeURIComponent(referenceId)}/simulate`,
      {
        method: 'POST',
        apiKey,
      }
    );

    if (!result.ok) {
      res.status(result.status >= 400 && result.status < 600 ? result.status : 502).json({
        error: extractErrorMessage(result.data, 'Gagal menyimulasikan pembayaran QRIS.'),
      });
      return;
    }

    const status = normalizeStatus(result.data.status);
    setCachedStatus(referenceId, status);
    res.json({ referenceId, status });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Koneksi ke BorderPay gagal.';
    res.status(502).json({ error: `Gagal menyimulasikan pembayaran: ${msg}` });
  }
});

app.post('/api/qris/webhook', async (req: Request, res: Response) => {
  const expectedToken = (process.env.BORDERPAY_WEBHOOK_TOKEN || '').trim();
  if (!expectedToken) {
    res.status(503).json({ error: 'BORDERPAY_WEBHOOK_TOKEN belum dikonfigurasi.' });
    return;
  }

  const headerToken = req.header('x-borderpay-token') || '';
  if (!safeTimingEqual(headerToken, expectedToken)) {
    res.status(401).json({ error: 'Token webhook tidak valid.' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const nestedData =
    body.data && typeof body.data === 'object' && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : null;
  const rawRefCandidate =
    typeof body.reference_id === 'string'
      ? body.reference_id
      : nestedData && typeof nestedData.reference_id === 'string'
      ? nestedData.reference_id
      : '';
  const rawRef = rawRefCandidate.trim();
  if (!isValidReferenceId(rawRef)) {
    res.status(400).json({ error: 'reference_id tidak valid.' });
    return;
  }

  const apiKey = getBorderPayApiKey();
  if (apiKey) {
    try {
      const verified = await fetchBorderPayJson(`/payments/${encodeURIComponent(rawRef)}`, {
        method: 'GET',
        apiKey,
      });
      if (verified.ok) {
        setCachedStatus(rawRef, normalizeStatus(verified.data.status));
      }
    } catch {
      // Ignore upstream transient error; polling continues to check
    }
  }

  res.json({ ok: true });
});

export default app;
