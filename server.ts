import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import {
  detectBorderPayMode,
  isValidReferenceId,
  normalizeBorderPayStatus,
  parseBorderPayCreateResponse,
  validateQrisAmount,
  type BorderPayStatus,
} from './src/utils/borderpay.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const BORDERPAY_BASE_URL = 'https://borderpay.id/api/v1';

interface CachedPaymentStatus {
  status: BorderPayStatus;
  updatedAt: number;
}

const paymentStatusCache = new Map<string, CachedPaymentStatus>();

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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Check whether BorderPay server key is configured (never exposes secret)
  app.get('/api/qris/config', (_req: Request, res: Response) => {
    const apiKey = getBorderPayApiKey();
    const mode = detectBorderPayMode(apiKey);
    res.json({
      configured: mode !== 'unconfigured',
      mode,
    });
  });

  // Create dynamic QRIS payment via BorderPay
  app.post('/api/qris/create', async (req: Request, res: Response) => {
    const apiKey = getBorderPayApiKey();
    const mode = detectBorderPayMode(apiKey);
    if (mode === 'unconfigured') {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'BORDERPAY_API_KEY belum dikonfigurasi pada server Secrets.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawRef = typeof body.referenceId === 'string' ? body.referenceId.trim() : '';
    if (!isValidReferenceId(rawRef)) {
      res.status(400).json({ error: 'Format referenceId tidak valid.' });
      return;
    }

    const validAmount = validateQrisAmount(body.amount);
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

      const parsed = parseBorderPayCreateResponse(result.data, rawRef, validAmount, mode);
      setCachedStatus(parsed.referenceId, parsed.status);
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Koneksi ke BorderPay gagal.';
      res.status(502).json({ error: `Gagal menghubungi BorderPay: ${msg}` });
    }
  });

  // Poll payment status from BorderPay
  app.get('/api/qris/status/:referenceId', async (req: Request, res: Response) => {
    const apiKey = getBorderPayApiKey();
    if (!apiKey) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'BORDERPAY_API_KEY belum dikonfigurasi pada server Secrets.',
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

      const status = normalizeBorderPayStatus(result.data.status);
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

  // Sandbox simulation endpoint (only enabled when key starts with bp_test_)
  app.post('/api/qris/simulate/:referenceId', async (req: Request, res: Response) => {
    const apiKey = getBorderPayApiKey();
    const mode = detectBorderPayMode(apiKey);
    if (mode === 'unconfigured') {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'BORDERPAY_API_KEY belum dikonfigurasi pada server Secrets.',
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

      const status = normalizeBorderPayStatus(result.data.status);
      setCachedStatus(referenceId, status);
      res.json({ referenceId, status });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Koneksi ke BorderPay gagal.';
      res.status(502).json({ error: `Gagal menyimulasikan pembayaran: ${msg}` });
    }
  });

  // BorderPay Webhook receiver with timing-safe token verification & re-fetch check
  app.post('/api/qris/webhook', async (req: Request, res: Response) => {
    const expectedToken = (process.env.BORDERPAY_WEBHOOK_TOKEN || '').trim();
    if (!expectedToken) {
      res.status(503).json({ error: 'Webhook token belum dikonfigurasi.' });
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
          setCachedStatus(rawRef, normalizeBorderPayStatus(verified.data.status));
        }
      } catch {
        // Ignore upstream transient error on webhook ack; polling will re-check
      }
    }

    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KarsaPOS server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
