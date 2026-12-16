import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import QRCode from "qrcode";
import { API_URL, getSession } from "../services/api.js";
import logoUrl from "../assets/jb-corporation-icon.png";
import tlxLogoUrl from "../assets/tlx-logo.png";
import locationIconUrl from "../assets/contact-location.svg";
import phoneIconUrl from "../assets/contact-phone.svg";
import emailIconUrl from "../assets/contact-email.svg";
import webIconUrl from "../assets/contact-web.svg";
import { quotationItemUnit, quotationProductLookup } from "./quotationUnit.js";

const COMPANY = {
  name: "JB CORPORATION",
  tagline: "Precision You Can Trust. Performance You Can Rely On.",
  address: "Shed No.151, Ved Industrial Park-2, Bhuvaldi Road, B/H Shreenath Estate, Near Hinglaj Mata Temple, Kathwada, Ahmedabad, Gujarat - 382430",
  phone: "+91 9265581679",
  email: "jbcorporation2023@gmail.com",
  website: "www.jbcorporation.co.in",
};

const BLUE = [9, 67, 135];
const ORANGE = [244, 102, 15];
const LIGHT_BLUE = [234, 242, 249];
const TEXT = [25, 39, 65];
const LIGHT_ORANGE = [255, 231, 214];

function money(value) {
  return Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function wholeRupees(value) {
  return Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function footerPhone(value) {
  const phone = String(value || "").trim();
  if (!phone) return COMPANY.phone;
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length >= 12) return phone.startsWith("+") ? phone : `+${phone}`;
  return `+91 ${phone}`;
}

function dateText(value) {
  const date = value ? new Date(value) : new Date();
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(date).replaceAll(" ", "-");
}

function quotationNumber(quotation) {
  if (quotation.preview) return "Draft preview";
  const year = quotation.quotationYear || new Date(quotation.quotationDate || quotation.createdAt || Date.now()).getFullYear();
  const serial = quotation.serialNumber || 1;
  const initial = String(quotation.creatorInitial || quotation.createdByName || "J").trim().charAt(0).toUpperCase();
  const revision = Number(quotation.revisionNumber || 0) > 0 ? `/R${quotation.revisionNumber}` : "";
  return `JB/QTN/${year}/${serial}/${initial}${revision}`;
}

function numberToWords(value) {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const belowThousand = (number) => {
    const parts = [];
    if (number >= 100) { parts.push(`${ones[Math.floor(number / 100)]} Hundred`); number %= 100; }
    if (number >= 20) { parts.push(tens[Math.floor(number / 10)]); number %= 10; }
    if (number > 0) parts.push(ones[number]);
    return parts.join(" ");
  };
  let number = Math.round(Number(value || 0));
  if (!number) return "Zero";
  const parts = [];
  [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"]].forEach(([size, label]) => {
    if (number >= size) { parts.push(`${belowThousand(Math.floor(number / size))} ${label}`); number %= size; }
  });
  if (number) parts.push(belowThousand(number));
  return parts.join(" ");
}

function sectionTitle(doc, title, x, y, width, color = ORANGE) {
  doc.setFillColor(...color);
  doc.roundedRect(x, y, width, 7, 1, 1, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(title, x + 3, y + 4.8);
}

function card(doc, x, y, width, height) {
  doc.setFillColor(...LIGHT_BLUE);
  doc.roundedRect(x, y, width, height, 1.5, 1.5, "F");
}

function field(doc, label, value, x, y, valueX, maxWidth, size = 7.6) {
  doc.setTextColor(...TEXT);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  doc.text(label, x, y);
  doc.setFont("helvetica", "normal");
  doc.text(":", valueX - 4, y);
  doc.text(String(value || "-"), valueX, y, { maxWidth });
}

async function imageData(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Image could not be loaded.");
  const blob = await response.blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function trimmedImageData(url) {
  const data = await imageData(url);
  const source = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = data;
  });
  const scale = Math.min(1, 1200 / Math.max(source.naturalWidth, source.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let left = canvas.width;
  let top = canvas.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const offset = (y * canvas.width + x) * 4;
      const visible = pixels[offset + 3] > 20 && (pixels[offset] < 245 || pixels[offset + 1] < 245 || pixels[offset + 2] < 245);
      if (!visible) continue;
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  if (right < left || bottom < top) return data;
  const padding = 4;
  left = Math.max(0, left - padding); top = Math.max(0, top - padding);
  right = Math.min(canvas.width - 1, right + padding); bottom = Math.min(canvas.height - 1, bottom + padding);
  const output = document.createElement("canvas");
  output.width = right - left + 1;
  output.height = bottom - top + 1;
  output.getContext("2d").drawImage(canvas, left, top, output.width, output.height, 0, 0, output.width, output.height);
  return output.toDataURL("image/png");
}

function productImageUrl(value) {
  if (!value) return "";
  if (/^(data:|blob:|https?:)/i.test(value)) return value;
  return new URL(String(value).replace(/^\/+/, ""), API_URL).toString();
}

async function productImage(value) {
  const data = await imageData(productImageUrl(value));
  const source = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = data;
  });
  const width = source.naturalWidth || 1;
  const height = source.naturalHeight || 1;
  const scale = Math.min(1, 600 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL("image/png"), width, height };
}

async function svgPngData(url, width = 480, height = 160, tint = "") {
  const response = await fetch(url);
  if (!response.ok) throw new Error("SVG asset could not be loaded.");
  let source = await response.text();
  if (tint) source = source.replaceAll("#094787", tint).replaceAll("#f4660f", tint);
  const objectUrl = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = reject;
      element.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const renderedWidth = image.naturalWidth * scale;
    const renderedHeight = image.naturalHeight * scale;
    context.drawImage(image, (width - renderedWidth) / 2, (height - renderedHeight) / 2, renderedWidth, renderedHeight);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function addPageFooter(doc, contactIcons, quotation, startPage = 1) {
  const currentUser = getSession()?.user;
  const isCreator = String(quotation.createdBy || "") === String(currentUser?.id || "");
  const creatorPhone = footerPhone(quotation.createdByPhone || (isCreator ? currentUser?.phone : ""));
  const creatorEmail = quotation.createdByEmail || (isCreator ? currentUser?.email : "") || COMPANY.email;
  const pages = doc.getNumberOfPages();
  for (let page = startPage; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFillColor(...BLUE);
    doc.roundedRect(10, 284.5, 190, 9.5, 1.2, 1.2, "F");
    const footerContacts = [[contactIcons.location, COMPANY.address], [contactIcons.phone, creatorPhone], [contactIcons.email, creatorEmail], [contactIcons.web, COMPANY.website]];
    const footerX = [13, 94, 128, 165];
    footerContacts.forEach(([icon, value], index) => {
      if (icon) doc.addImage(icon, "PNG", footerX[index] - 2, 287.1, 3.8, 3.8, undefined, "FAST");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(index === 0 ? 4.6 : 5.8);
      doc.text(value, footerX[index] + 4.3, index === 0 ? 288.4 : 289.9, { maxWidth: index === 0 ? 72 : 30, lineHeightFactor: 1.08 });
    });
  }
}

async function renderDocumentPdf(doc, { quotation, lead, products = [], bankDetails, documentType = 'quotation', showAmounts = true }) {
  const isSalesOrder = documentType !== 'quotation';
  const documentLabel = { 'sales-order': 'Sales Order', invoice: 'Invoice', proforma: 'Proforma Invoice' }[documentType] || 'Quotation';
  if (!bankDetails && !isSalesOrder) throw new Error('Bank details could not be loaded. Please try again.');
  const startPage = doc.getNumberOfPages();
  const documentNumber = isSalesOrder ? quotation.orderNumber || documentLabel : quotationNumber(quotation);
  const documentDate = isSalesOrder ? quotation.orderDate || quotation.createdAt : quotation.quotationDate || quotation.createdAt;
  doc.setProperties({ title: `${documentLabel} ${documentNumber}`, subject: `${documentLabel} for ${quotation.company || "company"}`, author: COMPANY.name });
  const svgAssets = await Promise.all([
    ...[locationIconUrl, phoneIconUrl, emailIconUrl, webIconUrl].map((url) => svgPngData(url, 128, 128, "#f4660f").catch(() => null)),
  ]);
  const [locationIcon, phoneIcon, emailIcon, webIcon] = svgAssets;
  const [brandLogo, tlxLogo] = await Promise.all([trimmedImageData(logoUrl).catch(() => null), trimmedImageData(tlxLogoUrl).catch(() => null)]);

  if (brandLogo) doc.addImage(brandLogo, "PNG", 20, 3, 14, 14, undefined, "FAST");
  doc.setTextColor(...BLUE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.text(COMPANY.name, 10, 21.5);
  doc.setTextColor(...TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.8);
  doc.text(["Precision You Can Trust.", "Performance You Can Rely On."], 33.5, 24, { align: "center", lineHeightFactor: 1.08 });
  doc.setDrawColor(...BLUE);
  doc.setLineWidth(0.45);
  doc.line(57, 3, 57, 27);
  doc.setTextColor(...BLUE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text(["Your Partner", "in Motion"], 63, 8, { lineHeightFactor: 1.08 });
  doc.text("for a", 63, 17);
  doc.setTextColor(...ORANGE);
  doc.setFont("helvetica", "bold");
  doc.text("Better", 73, 17);
  doc.text("Tomorrow", 63, 21.5);
  if (tlxLogo) doc.addImage(tlxLogo, "PNG", 148, 2.5, 47, 23, undefined, "FAST"); else {
    doc.setTextColor(...BLUE);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(24);
    doc.text("TL", 150, 21);
    doc.setTextColor(...ORANGE);
    doc.text("X", 174, 21);
  }

  doc.setDrawColor(...ORANGE);
  doc.setLineWidth(0.6);
  doc.line(10, 29, 200, 29);

  const address = [lead?.address1, lead?.address2, [lead?.area, lead?.city, lead?.state].filter(Boolean).join(", ")].filter(Boolean);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  const companyLines = doc.splitTextToSize(`M/s. ${quotation.company || ""}`, 97);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  const addressLines = address.flatMap((line) => doc.splitTextToSize(String(line), 97));
  const addressStartY = 51 + (companyLines.length - 1) * 5.3;
  const contactStartY = addressStartY + addressLines.length * 4.4 + 4.8;
  const panelHeight = Math.max(59, contactStartY + 17 - 32);
  const detailsBottomY = 32 + panelHeight;

  card(doc, 6, 32, 106, panelHeight);
  card(doc, 116, 43, 84, 16);
  card(doc, 116, 60, 84, panelHeight - 28);
  doc.setFillColor(...BLUE);
  doc.roundedRect(116, 32, 84, 9, 1.4, 1.4, "F");
  doc.setFillColor(...ORANGE);
  doc.triangle(119, 41, 126, 41, 133, 32, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(documentLabel.toUpperCase(), 195, 38.3, { align: "right" });
  doc.setTextColor(...TEXT);
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("To,", 10, 39);
  doc.setFontSize(11.5);
  doc.text(companyLines, 10, 45, { lineHeightFactor: 1.1 });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  addressLines.forEach((line, index) => doc.text(line, 10, addressStartY + index * 4.4));
  field(doc, "Contact Person", quotation.contactName || "-", 10, contactStartY, 47, 60, 8);
  field(doc, "Contact No.", quotation.phone, 10, contactStartY + 6, 47, 60, 8);
  field(doc, "Email", quotation.email, 10, contactStartY + 12, 47, 60, 8);

  const validUntil = new Date(documentDate || Date.now());
  validUntil.setDate(validUntil.getDate() + 15);
  field(doc, isSalesOrder ? documentType === 'proforma' ? 'Proforma No.' : documentType === 'invoice' ? 'Invoice No.' : 'Order No.' : "Quotation No.", documentNumber, 120, 47.8, 152, 43, 8);
  field(doc, "Date", dateText(documentDate), 120, 52.4, 152, 43, 8);
  field(doc, isSalesOrder ? "Status" : "Valid Until", isSalesOrder ? quotation.status || '-' : dateText(validUntil), 120, 57, 152, 43, 8);
  field(doc, "Kind Attn.", quotation.contactName || "-", 120, 66, 152, 43, 8);
  field(doc, "Subject", isSalesOrder ? `${documentLabel} for Products` : "Quotation for Linear Motion Products", 120, 71, 152, 43, 8);
  doc.setTextColor(...TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("Dear Sir/Madam,", 120, 79);
  doc.text(isSalesOrder ? `Please find the following items in this ${documentLabel.toLowerCase()}.` : "Thank you for your enquiry. We are pleased to submit our best offer for the following items.", 120, 83, { maxWidth: 75, lineHeightFactor: 1.12 });

  const productForItem = quotationProductLookup(products);
  const quotationItems = quotation.items || [];
  const itemGstRates = [...new Set(quotationItems.map((item) => Number(item.taxRate ?? 18)))];
  const gstTerm = itemGstRates.length <= 1 ? `Extra as applicable (${itemGstRates[0] ?? 18}%)` : "Extra at the item rates shown above";
  const productImages = await Promise.all(quotationItems.map((item) => {
    const image = productForItem(item)?.image;
    return image ? productImage(image).catch(() => null) : null;
  }));
  const freightPacking = Math.max(Number(quotation.freightPacking || 0), 0);
  const productsAmount = quotationItems.reduce((total, item) => total + Number(item.lineTotal ?? (Number(item.quantity || 0) * Number(item.unitPrice || 0))), 0);
  const itemDiscountAmount = quotationItems.reduce((total, item) => {
    const lineSubtotal = Number(item.lineSubtotal ?? (Number(item.quantity || 0) * Number(item.unitPrice || 0)));
    return total + Number(item.discountAmount ?? (lineSubtotal - Number(item.lineTotal ?? lineSubtotal)));
  }, 0);
  const generalDiscountAmount = Math.min(Math.max(Number(quotation.generalDiscountAmount || 0), 0), productsAmount);
  const generalDiscountFactor = productsAmount > 0 ? (productsAmount - generalDiscountAmount) / productsAmount : 1;
  const productTaxAmount = quotationItems.reduce((total, item) => {
    const lineAmount = Number(item.lineTotal ?? (Number(item.quantity || 0) * Number(item.unitPrice || 0)));
    const taxableLineAmount = lineAmount * generalDiscountFactor;
    return total + taxableLineAmount * Number(item.taxRate || 0) / 100;
  }, 0);
  const calculatedTax = Number((productTaxAmount + freightPacking * 0.18).toFixed(2));
  const taxAmount = isSalesOrder ? Number(quotation.taxAmount ?? calculatedTax) : calculatedTax;
  const taxableAmount = isSalesOrder
    ? Number(quotation.taxAmount == null ? quotation.amount || 0 : (Number(quotation.amount || 0) - taxAmount).toFixed(2))
    : Number(quotation.amount || 0);
  const totalDiscountAmount = Number((productsAmount + itemDiscountAmount + freightPacking - taxableAmount).toFixed(2));
  const grandTotal = Number((taxableAmount + taxAmount).toFixed(2));
  const rows = quotationItems.map((item, index) => {
    const product = productForItem(item);
    const modelCode = item.productCode || product?.partCode || product?.code || "";
    const description = item.description || item.productName || "Product";
    const quantity = Number(item.quantity || 0);
    const lineSubtotal = Number(item.lineSubtotal ?? (quantity * Number(item.unitPrice || 0)));
    const cells = [
      index + 1,
      modelCode || "-",
      product?.brand || "-",
      description,
      money(quantity).replace(/\.00$/, ""),
      quotationItemUnit(item, product),
    ];
    return showAmounts ? [...cells, money(item.unitPrice), money(lineSubtotal)] : cells;
  });
  autoTable(doc, {
    startY: detailsBottomY + 3,
    head: [["SR", "Model code", "Brand", "Description", "Qty", "Unit", ...(showAmounts ? ["Rate", "Amount"] : [])]],
    body: rows,
    margin: { left: 10, right: 10, bottom: 14 },
    theme: "grid",
    styles: { font: "helvetica", fontSize: 7, textColor: TEXT, lineColor: [204, 216, 227], lineWidth: 0.2, cellPadding: 1.5, valign: "middle" },
    headStyles: { fillColor: BLUE, textColor: [255, 255, 255], fontStyle: "bold", halign: "center" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: showAmounts
      ? { 0: { cellWidth: 9, halign: "center" }, 1: { cellWidth: 25 }, 2: { cellWidth: 20 }, 3: { cellWidth: 52 }, 4: { cellWidth: 11, halign: "center" }, 5: { cellWidth: 14, halign: "center" }, 6: { cellWidth: 27, halign: "right" }, 7: { cellWidth: 32, halign: "right" } }
      : { 0: { cellWidth: 10, halign: "center" }, 1: { cellWidth: 29 }, 2: { cellWidth: 22 }, 3: { cellWidth: 88 }, 4: { cellWidth: 16, halign: "center" }, 5: { cellWidth: 25, halign: "center" } },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 3 && productImages[data.row.index]) {
        data.cell.styles.cellPadding = { top: 1.5, right: 1.5, bottom: 1.5, left: 13 };
        data.cell.styles.minCellHeight = 12;
      }
    },
    didDrawCell(data) {
      const image = data.section === "body" && data.column.index === 3 ? productImages[data.row.index] : null;
      if (!image) return;
      const maxWidth = 8.5;
      const maxHeight = 8.5;
      const ratio = image.width / image.height;
      const width = ratio >= 1 ? maxWidth : maxHeight * ratio;
      const height = ratio >= 1 ? maxWidth / ratio : maxHeight;
      const x = data.cell.x + 1.5 + (maxWidth - width) / 2;
      const imageY = data.cell.y + (data.cell.height - height) / 2;
      doc.addImage(image.data, "PNG", x, imageY, width, height, undefined, "FAST");
    },
    showHead: "everyPage",
  });

  let y = doc.lastAutoTable.finalY + 6;
  const quotationNotes = String(quotation.notes || '').trim();
  if (quotationNotes) {
    const noteLines = doc.splitTextToSize(quotationNotes, 174);
    let lineOffset = 0;
    while (lineOffset < noteLines.length) {
      if (y > 175) { doc.addPage(); y = 14; }
      const maxLines = Math.max(1, Math.floor((205 - y - 9) / 3.2));
      const lines = noteLines.slice(lineOffset, lineOffset + maxLines);
      const boxHeight = 9 + lines.length * 3.2;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(215, 222, 230);
      doc.setLineWidth(0.25);
      doc.roundedRect(10, y, 190, boxHeight, 1.2, 1.2, 'FD');
      doc.setTextColor(...BLUE);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(lineOffset === 0 ? 'Notes' : 'Notes (continued)', 13, y + 5.5);
      doc.setTextColor(...TEXT);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(lines, 13, y + 10, { lineHeightFactor: 1.15 });
      y += boxHeight + 5;
      lineOffset += lines.length;
    }
  }
  if (y > 215) { doc.addPage(); y = 14; }
  sectionTitle(doc, "Terms & Conditions", 10, y, 108);
  sectionTitle(doc, "Commercial Summary", 122, y, 78);
  const terms = isSalesOrder ? [
    ["Prices", "INR, exclusive of GST (unless otherwise mentioned)"],
    ["GST", gstTerm],
    ["Payment Terms", "As mutually agreed"],
    ["Delivery", "As mutually agreed"],
    ["Freight", "As recorded in this order"],
    ["Packing & Forwarding", "As recorded in this order"],
    ["Document Status", quotation.status || "Pending"],
    ["Warranty", "As per manufacturer standard policy"],
    ["Availability", "Subject to stock availability"],
    ["Jurisdiction", "Ahmedabad, Gujarat"],
  ] : [
    ["Prices", "INR, exclusive of GST (unless otherwise mentioned)"],
    ["GST", gstTerm],
    ["Payment Terms", "Advance / As mutually agreed"],
    ["Delivery", "Ex-stock / Within 3-5 working days after confirmation"],
    ["Freight", "Extra at actual / To Pay"],
    ["Packing & Forwarding", "Extra if applicable"],
    ["Quotation Validity", "15 days from date of quotation"],
    ["Warranty", "As per manufacturer standard policy"],
    ["Availability", "Subject to stock availability at the time of order"],
    ["Jurisdiction", "Ahmedabad, Gujarat"],
  ];
  autoTable(doc, {
    startY: y + 7,
    body: terms.map(([label, value], index) => [index + 1, label, ":", value]),
    margin: { left: 10 },
    tableWidth: 108,
    theme: "plain",
    styles: { font: "helvetica", fontSize: 6.7, cellPadding: 0.75, textColor: TEXT, fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 29, fontStyle: "bold" }, 2: { cellWidth: 5, halign: "center" }, 3: { cellWidth: 66 } },
    alternateRowStyles: { fillColor: [238, 243, 248] },
  });
  const termsBottom = doc.lastAutoTable.finalY;
  const summaryRows = showAmounts ? [
    ["Basic Amount", "Rs.", money(productsAmount + itemDiscountAmount)],
    ["Freight / Packing", "Rs.", money(freightPacking)],
    ["Discount", "Rs.", `- ${money(totalDiscountAmount)}`],
    ["Taxable Amount", "Rs.", money(taxableAmount)],
    ["GST", "Rs.", money(taxAmount)],
    ["Grand Total", "Rs.", wholeRupees(grandTotal)],
  ] : [
    ["Order No.", ":", documentNumber],
    ["Date", ":", dateText(documentDate)],
    ["Status", ":", quotation.status || '-'],
    ["Products", ":", String(quotationItems.length)],
    ["Contact", ":", quotation.contactName || '-'],
    ["Source", ":", quotation.source || '-'],
  ];
  autoTable(doc, {
    startY: y + 7,
    body: summaryRows,
    margin: { left: 122 },
    tableWidth: 78,
    theme: "grid",
    styles: { font: "helvetica", fontSize: 7.4, cellPadding: 1.3, textColor: TEXT, lineColor: [215, 222, 230], lineWidth: 0.2 },
    columnStyles: { 0: { cellWidth: 43 }, 1: { cellWidth: 8, halign: "center" }, 2: { cellWidth: 27, halign: "right" } },
    didParseCell(data) {
      if (showAmounts && data.row.index === summaryRows.length - 1) { data.cell.styles.fontStyle = "bold"; data.cell.styles.fillColor = LIGHT_ORANGE; data.cell.styles.textColor = BLUE; }
    },
  });
  const wordsBoxY = doc.lastAutoTable.finalY;
  const wordsBoxHeight = Math.max(17, termsBottom - wordsBoxY);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(215, 222, 230);
  doc.setLineWidth(0.2);
  doc.rect(122, wordsBoxY, 78, wordsBoxHeight, "FD");
  const wordsY = wordsBoxY + 5;
  doc.setTextColor(...TEXT);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text(showAmounts ? "Amount in Words:" : `${documentLabel} Reference:`, 125, wordsY);
  doc.text(showAmounts ? `Rupees ${numberToWords(grandTotal)} Only.` : documentNumber, 125, wordsY + 5, { maxWidth: 71, lineHeightFactor: 1.15 });

  const showBank = Boolean(bankDetails?.upiId && showAmounts);
  const bankRows = showBank
    ? [["Account Name", bankDetails.accountName], ["Bank Name", bankDetails.bankName], ["Account Number", bankDetails.accountNumber], ["IFSC Code", bankDetails.ifsc], ["Branch", bankDetails.branch], ["UPI ID", bankDetails.upiId]]
    : [["Company", COMPANY.name], ["Address", COMPANY.address], ["Phone", COMPANY.phone], ["Email", COMPANY.email], ["Website", COMPANY.website]];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const wrappedBankRows = bankRows.map(([label, value]) => ({ label, lines: doc.splitTextToSize(`:   ${value}`, 65) }));
  const bankRowHeights = wrappedBankRows.map(({ lines }) => Math.max(4.4, lines.length * 3.3 + 0.8));
  const bankBoxHeight = Math.max(38, 9 + bankRowHeights.reduce((total, height) => total + height, 0));
  const lowerY = Math.max(termsBottom, wordsBoxY + wordsBoxHeight) + 6;
  if (lowerY > 266 - bankBoxHeight) { doc.addPage(); y = 14; } else y = lowerY;
  doc.setDrawColor(195, 213, 228);
  doc.setLineWidth(0.25);
  doc.roundedRect(10, y, 108, bankBoxHeight, 1.2, 1.2, "S");
  doc.roundedRect(122, y, 78, 38, 1.2, 1.2, "S");
  sectionTitle(doc, showBank ? "Bank Details" : "Company Details", 10, y, 108, BLUE);
  sectionTitle(doc, showBank ? "Scan to Pay" : "Order Details", 122, y, 78, BLUE);
  doc.setTextColor(...TEXT);
  doc.setFontSize(7.5);
  let bankRowY = y + 11.5;
  wrappedBankRows.forEach(({ label, lines }, index) => {
    doc.setFont("helvetica", "bold"); doc.text(label, 14, bankRowY);
    doc.setFont("helvetica", "normal"); doc.text(lines, 48, bankRowY, { lineHeightFactor: 1.15 });
    bankRowY += bankRowHeights[index];
  });
  if (showBank) {
    try {
      const upi = `upi://pay?pa=${encodeURIComponent(bankDetails.upiId)}&pn=${encodeURIComponent(bankDetails.accountName)}&am=${grandTotal.toFixed(2)}&cu=INR`;
      doc.addImage(await QRCode.toDataURL(upi, { width: 280, margin: 1, errorCorrectionLevel: "M" }), "PNG", 127, y + 8.5, 26, 26, undefined, "FAST");
    } catch { /* Payment information remains available even if QR rendering is unavailable. */ }
  }
  doc.setDrawColor(184, 196, 208);
  doc.setLineWidth(0.35);
  doc.line(157, y + 8, 157, y + 35);
  doc.setTextColor(...TEXT);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.text(showBank ? "Scan the QR code to" : documentLabel, 161, y + 13);
  doc.text(showBank ? "make payment via UPI" : "reference details", 161, y + 17.5);
  doc.setTextColor(...BLUE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text(showBank ? `UPI ID: ${bankDetails.upiId}` : documentNumber, 178.5, y + 27, { align: "center", maxWidth: 39 });

  const signatureY = y + bankBoxHeight + 4;
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...BLUE);
  doc.setFontSize(7.5);
  doc.text(`For ${COMPANY.name}`, 10, signatureY + 2.5);
  doc.setTextColor(...TEXT);
  // Temporarily hidden as requested. Restore these two lines when the signatory block is required.
  // doc.text(String(quotation.createdByName || COMPANY.name), 10, signatureY + 11);
  // doc.setFont("helvetica", "normal");
  // doc.text("Authorized Signatory", 10, signatureY + 14.5);
  doc.setTextColor(95, 105, 120);
  doc.setFontSize(7.1);
  doc.text(["Thank you for your business.", "We look forward to a long and mutually beneficial association."], 122, signatureY + 8, { maxWidth: 78, lineHeightFactor: 1.25 });

  addPageFooter(doc, { location: locationIcon, phone: phoneIcon, email: emailIcon, web: webIcon }, quotation, startPage);
  return doc;
}

export async function createQuotationPdf(options) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  return renderDocumentPdf(doc, options);
}

export async function createSalesOrdersPdf(orders, options = {}) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  for (const [index, order] of orders.entries()) {
    if (index > 0) doc.addPage();
    await renderDocumentPdf(doc, { ...options, quotation: order, lead: order.leadAddress, documentType: options.documentType || 'sales-order' });
  }
  return doc;
}

export async function downloadQuotationPdf(options) {
  const doc = await createQuotationPdf(options);
  const { quotation } = options;
  const safeName = String(quotation.company || "company").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "");
  doc.save(`${quotationNumber(quotation).replaceAll("/", "-")}-${safeName || "company"}.pdf`);
}
