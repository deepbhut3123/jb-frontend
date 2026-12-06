import assert from 'node:assert/strict';
import test from 'node:test';
import { quotationItemUnit, quotationProductLookup } from './quotationUnit.js';

test('quotation unit uses the catalog product even when an older quotation saved a different unit', () => {
  assert.equal(quotationItemUnit({ unit: 'Mtr', productName: 'LM25' }, { unit: 'Nos.' }), 'Nos.');
  assert.equal(quotationItemUnit({ unit: 'Nos.', productName: 'RACK' }, { unit: 'Mtr' }), 'Mtr');
});

test('quotation unit falls back to the saved item and then Nos. without a catalog product', () => {
  assert.equal(quotationItemUnit({ unit: 'Mtr' }), 'Mtr');
  assert.equal(quotationItemUnit({ productName: 'LM25' }), 'Nos.');
});

test('a catalog product without a stored unit uses the Product Master default instead of an old quotation unit', () => {
  const findProduct = quotationProductLookup([{ _id: 'bearing', partCode: 'TLX SBR16UU' }]);
  const item = { productId: 'bearing', productCode: 'TLX SBR16UU', unit: 'Mtr' };
  assert.equal(quotationItemUnit(item, findProduct(item)), 'Nos.');
});

test('quotation product lookup finds the current catalog record by ID or saved code', () => {
  const findProduct = quotationProductLookup([
    { _id: '1', partCode: 'TLX SBR16UU', unit: 'Mtr' },
    { _id: '1', partCode: 'TLX SBR16UU', unit: 'Nos.' },
    { _id: '2', partCode: 'TLX SBR16', unit: 'Mtr' },
  ]);
  assert.equal(quotationItemUnit({ productId: '1', unit: 'Mtr' }, findProduct({ productId: '1' })), 'Nos.');
  assert.equal(quotationItemUnit({ productCode: 'tlx sbr16', unit: 'Nos.' }, findProduct({ productCode: 'tlx sbr16' })), 'Mtr');
});
