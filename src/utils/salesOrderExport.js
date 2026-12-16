import { salesDocumentBaseName } from './salesDocumentFilename.js';

const orderDate = (order) => {
  const value = order.orderDate || order.createdAt;
  return value ? new Date(value) : null;
};

function addSheet(workbook, name, labels, widths) {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = widths.map((width) => ({ width }));
  const header = sheet.addRow(labels);
  header.height = 25;
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF392C98' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return sheet;
}

async function saveWorkbook(workbook, filename) {
  const data = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const exportNames = {
  'sales-order': { singular: 'Order', plural: 'Sales Orders', prefix: 'sales-orders' },
  invoice: { singular: 'Invoice', plural: 'Invoices', prefix: 'invoices' },
  proforma: { singular: 'Proforma Invoice', plural: 'Proforma Invoices', prefix: 'proforma-invoices' },
};

export async function downloadSalesOrderExcel(order, includeAmounts, documentType = 'sales-order') {
  const names = exportNames[documentType] || exportNames['sales-order'];
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'JB Corporation';
  const details = [
    [`${names.singular} number`, order.orderNumber], [`${names.singular} date`, orderDate(order)], ['Status', order.status],
    ['Customer', order.company], ['Contact', order.contactName], ['Email', order.email], ['Phone', order.phone],
    ['Address', order.address], ['Source', order.source],
    ...(includeAmounts ? [['Subtotal', Number(order.subtotal || 0)], ['Freight / packing', Number(order.freightPacking || 0)], ['Total', Number(order.amount || 0)]] : []),
    ['Notes', order.notes],
  ];
  const summary = addSheet(workbook, names.singular, ['Field', 'Value'], [24, 65]);
  details.forEach((entry) => summary.addRow(entry));
  summary.getCell('B3').numFmt = 'dd/mm/yyyy';
  if (includeAmounts) ['B11', 'B12', 'B13'].forEach((cell) => { summary.getCell(cell).numFmt = '#,##0.00'; });

  const products = addSheet(workbook, 'Products', ['Product code', 'Product', 'Description', 'Quantity', 'Unit', ...(includeAmounts ? ['Rate', 'GST %', 'Line amount'] : [])], [20, 30, 50, 14, 12, ...(includeAmounts ? [16, 12, 18] : [])]);
  (order.items || []).forEach((item) => products.addRow([
    item.productCode || '', item.productName || '', item.description || '', Number(item.quantity || 0), item.unit || '',
    ...(includeAmounts ? [Number(item.unitPrice || 0), Number(item.taxRate || 0), Number(item.lineTotal || 0)] : []),
  ]));
  if (includeAmounts) [6, 8].forEach((column) => { products.getColumn(column).numFmt = '#,##0.00'; });
  products.autoFilter = { from: 'A1', to: products.getCell(1, products.columnCount).address };
  await saveWorkbook(workbook, `${salesDocumentBaseName(order, documentType)}.xlsx`);
}

export async function downloadSalesOrdersExcel(orders, { dateFrom, dateTo, includeAmounts, documentType = 'sales-order' }) {
  const names = exportNames[documentType] || exportNames['sales-order'];
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'JB Corporation';
  const labels = [`${names.singular} number`, `${names.singular} date`, 'Status', 'Customer', 'Contact', 'Email', 'Phone', 'Address', 'Source', 'Product code', 'Product', 'Description', 'Quantity', 'Unit', ...(includeAmounts ? ['Rate', 'GST %', 'Line amount', 'Subtotal', 'Freight / packing', 'Total'] : []), 'Notes'];
  const widths = [22, 16, 15, 30, 24, 32, 18, 45, 24, 20, 28, 45, 14, 12, ...(includeAmounts ? [16, 12, 18, 18, 20, 18] : []), 45];
  const sheet = addSheet(workbook, names.plural, labels, widths);
  orders.forEach((order) => {
    (order.items?.length ? order.items : [null]).forEach((item) => sheet.addRow([
      order.orderNumber, orderDate(order), order.status, order.company, order.contactName, order.email, order.phone, order.address, order.source,
      item?.productCode || '', item?.productName || '', item?.description || '', item ? Number(item.quantity || 0) : null, item?.unit || '',
      ...(includeAmounts ? [item ? Number(item.unitPrice || 0) : null, item ? Number(item.taxRate || 0) : null, item ? Number(item.lineTotal || 0) : null, Number(order.subtotal || 0), Number(order.freightPacking || 0), Number(order.amount || 0)] : []),
      order.notes,
    ]));
  });
  sheet.getColumn(2).numFmt = 'dd/mm/yyyy';
  if (includeAmounts) [15, 17, 18, 19, 20].forEach((column) => { sheet.getColumn(column).numFmt = '#,##0.00'; });
  sheet.autoFilter = { from: 'A1', to: sheet.getCell(1, sheet.columnCount).address };
  await saveWorkbook(workbook, `${names.prefix}-${dateFrom || 'all'}-to-${dateTo || 'all'}.xlsx`);
}
