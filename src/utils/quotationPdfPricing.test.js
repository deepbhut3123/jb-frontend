import test from 'node:test';
import assert from 'node:assert/strict';
import { pdfSummaryDiscountAmount, quotationPdfItemPricing, quotationPdfSummaryPricing } from './quotationPdfPricing.js';

test('product amount includes its discount when there is no general discount', () => {
  const items = [{ quantity: 1, unitPrice: 2187.50, lineSubtotal: 2187.50, discountAmount: 218.75, lineTotal: 1968.75 }];
  assert.deepEqual(quotationPdfItemPricing(items[0]), { rate: 1968.75, amount: 1968.75 });
  assert.deepEqual(quotationPdfSummaryPricing({ amount: 1968.75 }, items), {
    productsAmount: 1968.75, freightPacking: 0, generalDiscountAmount: 0,
  });
});

test('general discount remains separate from discounted product amounts', () => {
  const items = [{ quantity: 2, unitPrice: 100, lineSubtotal: 200, discountAmount: 20, lineTotal: 180 }];
  assert.deepEqual(quotationPdfItemPricing(items[0]), { rate: 90, amount: 180 });
  assert.deepEqual(quotationPdfSummaryPricing({ generalDiscountAmount: 18, freightPacking: 5 }, items), {
    productsAmount: 180, freightPacking: 5, generalDiscountAmount: 18,
  });
});

test('sales order, PI and invoice summaries exclude product discounts', () => {
  const items = [{ quantity: 2, unitPrice: 100, lineSubtotal: 200, discountAmount: 20, lineTotal: 180 }];
  const summary = quotationPdfSummaryPricing({ freightPacking: 5 }, items);
  assert.equal(pdfSummaryDiscountAmount(summary, 185, true), 0);
  assert.equal(pdfSummaryDiscountAmount(summary, 167, true), 18);
  assert.equal(pdfSummaryDiscountAmount(summary, 167, false), 0);
});
