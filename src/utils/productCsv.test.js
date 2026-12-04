import assert from 'node:assert/strict';
import test from 'node:test';
import { exportProductsCsv, importProductsCsv, productCsvColumns } from './productCsv.js';

test('blank template contains only the import headers', () => {
  assert.equal(exportProductsCsv([]).replace(/^\uFEFF/, '').trim(), productCsvColumns.map(({ header }) => header).join(','));
  assert.equal(productCsvColumns.at(-1).header, 'Unit');
});

test('exported CSV imports quoted descriptions and inactive products', () => {
  const csv = exportProductsCsv([{ partCode: 'JB-01', description: 'Valve, "large"\nsteel', brand: 'JB', category: 'Valves', subCategory: 'Steel', subSubCategory: 'Stainless', hsnCode: '1234', taxRate: 5, unit: 'Mtr', dollarAmount: 129.5, marginPercent: 12, isActive: false, image: '/public/products/valve.png' }]);
  const result = importProductsCsv(csv);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.products, [{ rowNumber: 2, partCode: 'JB-01', description: 'Valve, "large"\nsteel', brand: 'JB', category: 'Valves', subCategory: 'Steel', subSubCategory: 'Stainless', hsnCode: '1234', taxRate: 5, currency: 'USD', dollarAmount: 129.5, marginPercent: 12, isActive: false, image: '/public/products/valve.png', unit: 'Mtr' }]);
});

test('import rejects duplicate part codes and invalid prices without sending those rows', () => {
  const csv = `${exportProductsCsv([])}jb-01,Valve,,Valves,,,,18,USD,100,0,Yes,\r\nJB-01,Other,,Valves,,,,18,USD,50,0,Yes,\r\nJB-03,Other,,Valves,,,,18,USD,-1,0,Yes,\r\n`;
  const result = importProductsCsv(csv);
  assert.equal(result.products.length, 1);
  assert.equal(result.errors.length, 2);
});

test('import keeps category paths from skipped products and category-only rows', () => {
  const csv = `${exportProductsCsv([])}JB-01,Valve,,Valves,Steel,Stainless,,18,INR,-1,0,Yes,\r\n,,,Pumps,Hydraulic,,,,,,,,\r\n`;
  const result = importProductsCsv(csv);
  assert.equal(result.products.length, 0);
  assert.equal(result.errors.length, 1);
  assert.deepEqual(result.categories, [
    { category: 'Valves', subCategory: 'Steel', subSubCategory: 'Stainless' },
    { category: 'Pumps', subCategory: 'Hydraulic', subSubCategory: '' },
  ]);
});

test('import requires the template columns', () => {
  assert.throws(() => importProductsCsv('Part Code,Description\nJB-01,Valve'), /Missing columns/);
});

test('previous templates without a sub-sub category column still import', () => {
  const csv = 'Part Code,Description,Brand,Category,Sub Category,HSN Code,GST Rate,MRP,Active,Image URL\nJB-02,Valve,,Valves,,,18,100,Yes,';
  const result = importProductsCsv(csv);
  assert.deepEqual(result.errors, []);
  assert.equal(Object.hasOwn(result.products[0], 'subSubCategory'), false);
  assert.equal(result.products[0].dollarAmount, 100);
  assert.equal(result.products[0].marginPercent, 0);
  assert.equal(result.products[0].unit, 'Nos.');
});

test('import rejects unsupported units', () => {
  const csv = `${exportProductsCsv([])}JB-04,Pipe,,Pipes,,,,18,INR,100,0,Yes,,Box\r\n`;
  const result = importProductsCsv(csv);
  assert.equal(result.products.length, 0);
  assert.match(result.errors[0], /Unit must be Nos\. or Mtr/);
});

test('INR imports use the price directly and do not apply USD conversion', () => {
  const csv = `${exportProductsCsv([])}JB-03,Local part,,Parts,,,,18,INR,1250,15,Yes,\r\n`;
  const result = importProductsCsv(csv);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products[0].currency, 'INR');
  assert.equal(result.products[0].mrp, 1250);
  assert.equal(result.products[0].dollarAmount, 0);
  assert.equal(result.products[0].marginPercent, 0);
});

test('INR product exports preserve currency and the direct price', () => {
  const csv = exportProductsCsv([{ partCode: 'JB-INR', description: 'Local part', category: 'Parts', currency: 'INR', mrp: 1250, dollarAmount: 0 }]);
  const result = importProductsCsv(csv);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products[0].currency, 'INR');
  assert.equal(result.products[0].mrp, 1250);
});
