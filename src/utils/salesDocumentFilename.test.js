import assert from 'node:assert/strict';
import { test } from 'node:test';
import { salesDocumentBaseName } from './salesDocumentFilename.js';

test('single document filenames use their initials and customer name', () => {
  for (const [type, prefix] of [['sales-order', 'SO'], ['proforma', 'PI'], ['invoice', 'INV']]) {
    assert.equal(salesDocumentBaseName({ company: 'JB Corporation', phone: '+91 9876543210' }, type), `${prefix}-JB-Corporation`);
  }
});

test('mobile number replaces a missing customer name', () => {
  assert.equal(salesDocumentBaseName({ company: 'N/A', phone: '+91 98765 43210' }, 'invoice'), 'INV-9876543210');
  assert.equal(salesDocumentBaseName({ company: '', phone: '', orderNumber: 'PI-2026-001' }, 'proforma'), 'PI-2026-001');
});
