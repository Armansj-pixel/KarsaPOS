import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectBorderPayMode,
  generateQrisReferenceId,
  isValidReferenceId,
  normalizeBorderPayStatus,
  parseBorderPayCreateResponse,
  sanitizeHttpsUrl,
  validateQrisAmount,
} from './borderpay';

test('validates reference IDs strictly per BorderPay rules', () => {
  assert.equal(isValidReferenceId('KPOS-1700000000-ab12cd'), true);
  assert.equal(isValidReferenceId('ORD_001.1'), true);
  assert.equal(isValidReferenceId(''), false);
  assert.equal(isValidReferenceId('../etc/passwd'), false);
  assert.equal(isValidReferenceId('order with spaces'), false);
  assert.equal(isValidReferenceId('a'.repeat(65)), false);
});

test('generates valid QRIS reference IDs', () => {
  const ref = generateQrisReferenceId(1700000000000, 'xyz99');
  assert.equal(ref, 'KPOS-1700000000000-xyz99');
  assert.equal(isValidReferenceId(ref), true);
});

test('validates QRIS payment amounts', () => {
  assert.equal(validateQrisAmount(50000), 50000);
  assert.equal(validateQrisAmount(15000.4), 15000);
  assert.equal(validateQrisAmount(50), null);
  assert.equal(validateQrisAmount(-100), null);
  assert.equal(validateQrisAmount(Number.NaN), null);
});

test('detects BorderPay mode from API key prefix without exposing key', () => {
  assert.equal(detectBorderPayMode(undefined), 'unconfigured');
  assert.equal(detectBorderPayMode(''), 'unconfigured');
  assert.equal(detectBorderPayMode('bp_test_123'), 'sandbox');
  assert.equal(detectBorderPayMode('bp_live_123'), 'live');
});

test('sanitizes pay_url to block non-https schemes', () => {
  assert.equal(sanitizeHttpsUrl('https://borderpay.id/pay/ORD-1'), 'https://borderpay.id/pay/ORD-1');
  assert.equal(sanitizeHttpsUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpsUrl('http://insecure.example.com'), null);
  assert.equal(sanitizeHttpsUrl('not-a-url'), null);
});

test('parses BorderPay payment response safely', () => {
  const parsed = parseBorderPayCreateResponse(
    {
      reference_id: 'KPOS-123',
      status: 'pending',
      amount: 75000,
      customer_pays: 75000,
      merchant_receives: 74250,
      fee: 750,
      pay_url: 'https://borderpay.id/pay/KPOS-123',
      qr_string: '000201010212',
      expires_at: '2026-12-12T10:00:00Z',
    },
    'KPOS-fallback',
    75000,
    'sandbox'
  );

  assert.equal(parsed.referenceId, 'KPOS-123');
  assert.equal(parsed.status, 'pending');
  assert.equal(parsed.fee, 750);
  assert.equal(parsed.qrString, '000201010212');
  assert.equal(parsed.payUrl, 'https://borderpay.id/pay/KPOS-123');
  assert.equal(normalizeBorderPayStatus('paid'), 'paid');
  assert.equal(normalizeBorderPayStatus('unknown'), 'pending');
});
