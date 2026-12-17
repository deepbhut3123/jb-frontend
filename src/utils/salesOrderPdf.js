import { api } from '../services/api.js';
import { createQuotationPdf, createSalesOrdersPdf } from './quotationPdf.js';
import { salesDocumentBaseName } from './salesDocumentFilename.js';

function documentOrder(order) {
  return {
    ...order,
    leadAddress: { address1: order.address || '' },
    items: (order.items || []).map((item) => ({ ...item, unit: item.unit || 'Nos.' })),
  };
}

async function pdfAssets(orders, token, includeAmounts) {
  const bankRequest = includeAmounts ? api.bankSettings(token).then((result) => result.settings).catch(() => null) : Promise.resolve(null);
  const ids = [...new Set(orders.flatMap((order) => (order.items || []).map((item) => String(item.productId || '')).filter(Boolean)))];
  const codes = [...new Set(orders.flatMap((order) => (order.items || []).map((item) => String(item.productCode || item.productName || '').trim().toUpperCase()).filter(Boolean)))];
  const products = [];
  if (ids.length || codes.length) {
    const batches = [];
    for (let index = 0; index < Math.max(ids.length, codes.length); index += 50) {
      batches.push({ ids: ids.slice(index, index + 50).join(','), codes: codes.slice(index, index + 50).join(','), limit: 1000 });
    }
    const results = await Promise.all(batches.map((params) => api.products(token, params).catch(() => ({ products: [] }))));
    products.push(...results.flatMap((result) => result.products || []));
  }
  return { bankDetails: await bankRequest, products };
}

export async function downloadSalesOrderPdf(order, includeAmounts, token, documentType = 'sales-order') {
  const doc = await createSalesDocumentPdf(order, includeAmounts, token, documentType);
  doc.save(`${salesDocumentBaseName(order, documentType)}.pdf`);
}

export async function createSalesDocumentPdf(order, includeAmounts, token, documentType = 'sales-order') {
  const mapped = documentOrder(order);
  const assets = await pdfAssets([order], token, includeAmounts);
  return createQuotationPdf({ quotation: mapped, lead: mapped.leadAddress, documentType, showAmounts: includeAmounts, ...assets });
}

export async function downloadSalesOrdersPdf(orders, { dateFrom, dateTo, includeAmounts, token, documentType = 'sales-order' }) {
  const mapped = orders.map(documentOrder);
  const assets = await pdfAssets(orders, token, includeAmounts);
  const doc = await createSalesOrdersPdf(mapped, { documentType, showAmounts: includeAmounts, ...assets });
  const prefix = { 'sales-order': 'sales-orders', invoice: 'invoices', proforma: 'proforma-invoices' }[documentType] || 'documents';
  doc.save(`${prefix}-${dateFrom || 'all'}-to-${dateTo || 'all'}.pdf`);
}
