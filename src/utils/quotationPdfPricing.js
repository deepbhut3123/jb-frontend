export function quotationPdfItemPricing(item) {
  const quantity = Number(item.quantity || 0);
  const subtotal = Number(item.lineSubtotal ?? (quantity * Number(item.unitPrice || 0)));
  const discount = Number(item.discountAmount ?? (subtotal * Number(item.discountPercent || 0) / 100));
  const amount = Number(item.lineTotal ?? (subtotal - discount));
  return { rate: quantity > 0 ? amount / quantity : 0, amount };
}

export function quotationPdfSummaryPricing(quotation, items) {
  const productsAmount = items.reduce((total, item) => total + quotationPdfItemPricing(item).amount, 0);
  const freightPacking = Math.max(Number(quotation.freightPacking || 0), 0);
  const generalDiscountAmount = Math.min(Math.max(Number(quotation.generalDiscountAmount || 0), 0), productsAmount);
  return { productsAmount, freightPacking, generalDiscountAmount };
}

export function pdfSummaryDiscountAmount(summary, taxableAmount, isSalesOrder) {
  return isSalesOrder
    ? Math.max(Number((summary.productsAmount + summary.freightPacking - taxableAmount).toFixed(2)), 0)
    : summary.generalDiscountAmount;
}
