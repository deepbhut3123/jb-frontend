const prefixes = { 'sales-order': 'SO', proforma: 'PI', invoice: 'INV' };

function safePart(value) {
  return String(value || '').trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[._-]+|[._-]+$/g, '').slice(0, 80);
}

export function salesDocumentBaseName(order, documentType = 'sales-order') {
  const prefix = prefixes[documentType] || prefixes['sales-order'];
  const company = String(order.company || '').trim();
  const customerName = /^(?:n\/?a|unnamed company|unknown)$/i.test(company) ? '' : safePart(company);
  const phoneDigits = String(order.phone || '').replace(/\D/g, '');
  const mobileNumber = phoneDigits.length === 12 && phoneDigits.startsWith('91') ? phoneDigits.slice(2) : phoneDigits;
  const customerOrMobile = customerName || mobileNumber;
  return customerOrMobile ? `${prefix}-${customerOrMobile}` : safePart(order.orderNumber) || `${prefix}-Customer`;
}
