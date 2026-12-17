import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDocument, paymentStatus, validateDocumentInput } from '../shared/documents.js';

test('exclusive GST calculates subtotal, taxable amount, tax and pending', () => {
  const result = calculateDocument({ items: [{ quantity: 2, unitPrice: 1000 }, { quantity: 1, unitPrice: 500 }], taxRate: 18, taxMode: 'exclusive', discountType: 'fixed', discountValue: 100, paidAmount: 1000 });
  assert.equal(result.subtotal, 2500);
  assert.equal(result.discount, 100);
  assert.equal(result.taxableAmount, 2400);
  assert.equal(result.taxAmount, 432);
  assert.equal(result.grandTotal, 2832);
  assert.equal(result.pendingAmount, 1832);
  assert.equal(result.paymentStatus, 'Partially paid');
});

test('inclusive tax separates tax from the tax-inclusive total', () => {
  const result = calculateDocument({ items: [{ quantity: 1, unitPrice: 118 }], taxRate: 18, taxMode: 'inclusive', paidAmount: 118 });
  assert.equal(result.taxableAmount, 100);
  assert.equal(result.taxAmount, 18);
  assert.equal(result.grandTotal, 118);
  assert.equal(result.paymentStatus, 'Paid');
});

test('percentage discounts are capped at subtotal and status is deterministic', () => {
  const result = calculateDocument({ items: [{ quantity: 1, unitPrice: 100 }], taxRate: 0, discountType: 'percentage', discountValue: 150 });
  assert.equal(result.discount, 100);
  assert.equal(result.grandTotal, 0);
  assert.equal(paymentStatus(0, 0), 'Unpaid');
});

test('document validation rejects invalid quantities and tax rates', () => {
  assert.throws(() => validateDocumentInput({ items: [{ quantity: 0, unitPrice: 100 }], taxRate: 18 }), /quantity/);
  assert.throws(() => validateDocumentInput({ items: [{ quantity: 1, unitPrice: 100 }], taxRate: 101 }), /Tax rate/);
});
