import { useEffect, useRef, useState } from 'react';
import { AutoComplete, Dropdown, Select, Tooltip } from 'antd';
import { ClipboardList, Download, Edit3, Eye, FileText, LoaderCircle, Mail, MessageCircle, Plus, Search, Send, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import dayjs from 'dayjs';
import { api, getSession } from '../../../services/api.js';
import { can, isAdministrator } from '../../../utils/permissions.js';
import { formatDisplayDate } from '../CrmUtils.jsx';
import { LeadDropdown } from '../CrmControls.jsx';
import LoadingButton from '../../../components/LoadingButton.jsx';
import TableSkeletonRows from '../../../components/TableSkeletonRows.jsx';
import { navigate } from '../../../utils/navigation.js';
import { downloadSalesOrderExcel, downloadSalesOrdersExcel } from '../../../utils/salesOrderExport.js';

const emptyItem = () => ({ productId: '', productCode: '', productName: '', description: '', unit: '', quantity: 1, unitPrice: '', taxRate: 18, discountPercent: 0 });
const emptyForm = () => ({ customerLeadId: '', contactPersonId: '', contactPersonKey: '', company: '', contactName: '', email: '', phone: '', address: '', orderDate: dayjs().format('YYYY-MM-DD'), status: 'Pending', freightPacking: 0, generalDiscountPercent: 0, generalDiscountAmount: 0, generalDiscountMode: 'percent', notes: '', items: [emptyItem()] });
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const orderStatuses = ['Pending', 'Processing', 'Completed', 'Cancelled'];
const documentOptions = {
  salesOrders: { title: 'Sales Orders', singular: 'sales order', plural: 'sales orders', documentType: 'sales-order' },
  invoices: { title: 'Invoices', singular: 'invoice', plural: 'invoices', documentType: 'invoice' },
  proformaInvoices: { title: 'Proforma Invoices', singular: 'proforma invoice', plural: 'proforma invoices', documentType: 'proforma' },
};
const exportPeriods = [
  { value: 'today', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'month', label: 'This month' },
  { value: 'previousMonth', label: 'Previous month' },
  { value: 'all', label: 'All dates' },
  { value: 'custom', label: 'Custom dates' },
];

function exportDates(period, from, to) {
  const today = dayjs();
  if (period === 'all') return { dateFrom: '', dateTo: '' };
  if (period === 'custom') return { dateFrom: from, dateTo: to };
  if (period === 'month') return { dateFrom: today.startOf('month').format('YYYY-MM-DD'), dateTo: today.format('YYYY-MM-DD') };
  if (period === 'previousMonth') return { dateFrom: today.subtract(1, 'month').startOf('month').format('YYYY-MM-DD'), dateTo: today.subtract(1, 'month').endOf('month').format('YYYY-MM-DD') };
  return { dateFrom: today.subtract(Number(period === 'today' ? 1 : period) - 1, 'day').format('YYYY-MM-DD'), dateTo: today.format('YYYY-MM-DD') };
}

function itemAmounts(item) {
  const lineSubtotal = Number(((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0)).toFixed(2));
  const discountAmount = Number((lineSubtotal * (Number(item.discountPercent) || 0) / 100).toFixed(2));
  return { lineSubtotal, discountAmount, lineTotal: Number((lineSubtotal - discountAmount).toFixed(2)) };
}

function orderTotals(form) {
  const lines = form.items.map((item) => ({ ...itemAmounts(item), taxRate: Number(item.taxRate) || 0 }));
  const subtotal = lines.reduce((sum, item) => sum + item.lineTotal, 0);
  const freightPacking = Number(form.freightPacking) || 0;
  const generalDiscountAmount = form.generalDiscountMode === 'amount'
    ? Math.min(Math.max(Number(form.generalDiscountAmount) || 0, 0), subtotal)
    : Number((subtotal * Math.min(Math.max(Number(form.generalDiscountPercent) || 0, 0), 100) / 100).toFixed(2));
  const generalDiscountPercent = subtotal > 0 ? Number((generalDiscountAmount / subtotal * 100).toFixed(2)) : 0;
  const discountFactor = subtotal > 0 ? (subtotal - generalDiscountAmount) / subtotal : 1;
  const taxAmount = lines.reduce((sum, item) => sum + item.lineTotal * discountFactor * item.taxRate / 100, 0) + freightPacking * 0.18;
  const taxable = Number((subtotal - generalDiscountAmount + freightPacking).toFixed(2));
  return { productsAmount: subtotal, discountAmount: lines.reduce((sum, item) => sum + item.discountAmount, 0), generalDiscountAmount, generalDiscountPercent, taxable, taxAmount: Number(taxAmount.toFixed(2)), amount: Number((taxable + Number(taxAmount.toFixed(2))).toFixed(2)) };
}

function SalesOrdersWorkspace({ token, documentKind = 'salesOrders' }) {
  const document = documentOptions[documentKind];
  const isSalesOrder = documentKind === 'salesOrders';
  const listDocuments = (params) => isSalesOrder ? api.salesOrders(token, params) : api.billingDocuments(token, documentKind, params);
  const user = getSession()?.user;
  const showAmount = isAdministrator(user);
  const canCreate = can(user, `${documentKind}.create`);
  const canEdit = can(user, `${documentKind}.edit`);
  const canDelete = can(user, `${documentKind}.delete`);
  const canViewLeads = can(user, 'leads.view');
  const canViewProducts = can(user, 'products.view');
  const [orders, setOrders] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [preview, setPreview] = useState(null);
  const previewUrl = useRef(null);
  const previewRequest = useRef(0);
  const emailSubmitRef = useRef(null);
  const [deleteDialog, setDeleteDialog] = useState(null);
  const [pendingStatuses, setPendingStatuses] = useState({});
  const [exportDialog, setExportDialog] = useState(false);
  const [exportPeriod, setExportPeriod] = useState('30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const dialogMode = dialog?.mode;
  const selectedCompany = companies.find((lead) => String(lead._id) === String(form.customerLeadId));
  const companyPeople = selectedCompany?.companyPersons || [];
  const selectedPersonKey = companyPeople.map((person, index) => ({ person, key: person._id || `legacy-${index}` })).find(({ person, key }) => String(key) === String(form.contactPersonKey) || (!form.contactPersonKey && person.name?.trim().toLowerCase() === form.contactName.trim().toLowerCase()))?.key || '';
  const savedCompanyOption = dialog?.mode === 'edit' && form.company && !selectedCompany
    ? { value: form.customerLeadId || `legacy:${dialog.order._id}`, label: form.company }
    : null;
  const companyOptions = [...companies.map((lead) => ({ value: lead._id, label: (lead.company && lead.company !== 'N/A' ? lead.company : 'Unnamed company').toLocaleUpperCase('en-IN') })), ...(savedCompanyOption ? [savedCompanyOption] : [])];
  const productOptions = products.filter((product) => product.isActive !== false).map((product) => {
    const code = product.partCode || product.code || product.name || 'Product';
    const description = product.description || product.name || '';
    const price = Number(product.finalRate ?? product.mrp ?? product.salePrice ?? 0);
    return { value: code, label: code, productId: product._id, description, price, searchText: `${code} ${product.name || ''} ${description} ${product.brand || ''}`.toLowerCase() };
  });
  const currentTotals = orderTotals(form);

  useEffect(() => () => {
    previewRequest.current += 1;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);

  useEffect(() => {
    if (!dialogMode || (!isSalesOrder && !canViewLeads)) return undefined;
    let active = true;
    setLoadingCompanies(true);
    async function loadCompanies() {
      try {
        const first = await api.leads(token, { page: 1, limit: 100 });
        const totalPages = first.pagination?.totalPages || 1;
        const remaining = totalPages > 1 ? await Promise.all(Array.from({ length: totalPages - 1 }, (_, index) => api.leads(token, { page: index + 2, limit: 100 }))) : [];
        if (active) setCompanies([...(first.leads || []), ...remaining.flatMap((page) => page.leads || [])]);
      } catch (error) { if (active) toast.error(error.message); }
      finally { if (active) setLoadingCompanies(false); }
    }
    loadCompanies();
    return () => { active = false; };
  }, [canViewLeads, dialogMode, isSalesOrder, token]);

  useEffect(() => {
    if (!dialogMode || (!isSalesOrder && !canViewProducts)) return undefined;
    let active = true;
    setLoadingProducts(true);
    async function loadProducts() {
      try {
        const first = await api.products(token, { page: 1, limit: 1000 });
        const totalPages = first.pagination?.totalPages || 1;
        const remaining = totalPages > 1 ? await Promise.all(Array.from({ length: totalPages - 1 }, (_, index) => api.products(token, { page: index + 2, limit: 1000 }))) : [];
        if (active) setProducts([...(first.products || []), ...remaining.flatMap((page) => page.products || [])]);
      } catch (error) { if (active) toast.error(error.message); }
      finally { if (active) setLoadingProducts(false); }
    }
    loadProducts();
    return () => { active = false; };
  }, [canViewProducts, dialogMode, isSalesOrder, token]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      (isSalesOrder ? api.salesOrders(token, { page: 1, limit: 100, search: search.trim(), status: status === 'All' ? '' : status }) : api.billingDocuments(token, documentKind, { page: 1, limit: 100, search: search.trim(), status: status === 'All' ? '' : status }))
        .then((response) => { if (active) setOrders(response.orders || []); })
        .catch((error) => { if (active) toast.error(error.message); })
        .finally(() => { if (active) setLoading(false); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [documentKind, isSalesOrder, search, status, token]);

  function openCreate() {
    setForm(emptyForm());
    setDialog({ mode: 'create' });
  }

  function openEdit(order) {
    const productsAmount = (order.items || []).reduce((sum, item) => sum + Number(item.lineTotal ?? Number(item.quantity || 0) * Number(item.unitPrice || 0)), 0);
    const savedDiscount = order.generalDiscountAmount ?? (order.taxAmount == null ? 0 : Math.max(Number((productsAmount + Number(order.freightPacking || 0) - (Number(order.amount || 0) - Number(order.taxAmount))).toFixed(2)), 0));
    setForm({
      customerLeadId: order.customerLeadId || order.leadId || '', contactPersonId: order.contactPersonId || '', contactPersonKey: order.contactPersonId || '',
      company: order.company || '', contactName: order.contactName || '', email: order.email || '', phone: order.phone || '',
      address: order.address || '', orderDate: dayjs(order.orderDate || order.createdAt).format('YYYY-MM-DD'), status: order.status || 'Pending',
      freightPacking: order.freightPacking || 0, generalDiscountAmount: savedDiscount, generalDiscountPercent: productsAmount > 0 ? Number((savedDiscount / productsAmount * 100).toFixed(2)) : 0, generalDiscountMode: 'amount', notes: order.notes || '',
      items: order.items?.length ? order.items.map((item) => ({ ...item, quantity: item.quantity ?? 1, unitPrice: item.unitPrice ?? '', taxRate: item.taxRate ?? 18, discountPercent: item.discountPercent ?? 0 })) : [emptyItem()],
    });
    setDialog({ mode: 'edit', order });
  }

  function selectCompany(customerLeadId) {
    const lead = companies.find((item) => String(item._id) === String(customerLeadId));
    if (!lead) return;
    setForm((current) => ({ ...current, customerLeadId, contactPersonId: '', contactPersonKey: '', company: lead.company === 'N/A' ? '' : lead.company || '', contactName: '', email: '', phone: '', address: [lead.address1, lead.address2, lead.area, lead.city, lead.state].filter(Boolean).join(', ') }));
  }

  function selectPerson(contactPersonKey) {
    const person = companyPeople.find((item, index) => String(item._id || `legacy-${index}`) === String(contactPersonKey));
    setForm((current) => person ? { ...current, contactPersonId: person._id || '', contactPersonKey, contactName: person.name || '', email: person.email || '', phone: person.number || person.contactNumber || '' } : { ...current, contactPersonId: '', contactPersonKey: '', contactName: '', email: '', phone: '' });
  }

  async function submitOrder(event) {
    event.preventDefault();
    const sendEmail = event.nativeEvent.submitter?.dataset.sendEmail === 'true';
    if (sendEmail && !form.email.trim()) return toast.error('Add a recipient email address before sending.');
    if (isSalesOrder && dialog.mode === 'create' && !form.customerLeadId) return toast.error(`Select a company for this ${document.singular}.`);
    if (form.items.some((item) => !String(item.productName || '').trim() || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 || item.unitPrice === '' || !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0 || item.taxRate === '' || !Number.isFinite(Number(item.taxRate)) || Number(item.taxRate) < 0 || Number(item.taxRate) > 100 || item.discountPercent === '' || !Number.isFinite(Number(item.discountPercent)) || Number(item.discountPercent) < 0 || Number(item.discountPercent) > 100)) return toast.error('Enter a product, quantity, valid rate, GST percentage, and discount percentage for every item.');
    const totals = orderTotals(form);
    const requestedGeneralDiscount = Number(form.generalDiscountMode === 'amount' ? form.generalDiscountAmount : form.generalDiscountPercent);
    if (!Number.isFinite(requestedGeneralDiscount) || requestedGeneralDiscount < 0 || requestedGeneralDiscount > (form.generalDiscountMode === 'amount' ? totals.productsAmount : 100)) return toast.error('Enter a valid general discount within the products total.');
    setSaving(true);
    setSendingEmail(sendEmail);
    let savedOrder = false;
    try {
      const payload = { ...form, generalDiscountAmount: totals.generalDiscountAmount, generalDiscountPercent: form.generalDiscountMode === 'percent' ? Number(form.generalDiscountPercent) : totals.generalDiscountPercent, items: form.items.map((item) => ({ ...item, productName: item.productName.trim() })) };
      const result = dialog.mode === 'create'
        ? isSalesOrder ? await api.createSalesOrder(token, payload) : await api.createBillingDocument(token, documentKind, payload)
        : isSalesOrder ? await api.updateSalesOrder(token, dialog.order._id, payload) : await api.updateBillingDocument(token, documentKind, dialog.order._id, payload);
      setOrders((current) => dialog.mode === 'create'
        ? [result.order, ...current.filter((order) => order._id !== result.order._id)]
        : current.map((order) => order._id === result.order._id ? result.order : order));
      savedOrder = true;
      if (sendEmail) {
        setDialog({ mode: 'edit', order: result.order });
        const { createSalesDocumentPdf } = await import('../../../utils/salesOrderPdf.js');
        const pdf = await createSalesDocumentPdf(result.order, showAmount, token, document.documentType);
        const sent = isSalesOrder
          ? await api.sendSalesOrderEmail(token, result.order._id, pdf.output('blob'))
          : await api.sendBillingDocumentEmail(token, documentKind, result.order._id, pdf.output('blob'));
        setOrders((current) => current.map((order) => order._id === sent.order._id ? sent.order : order));
        setDialog(null);
        toast.success(sent.message);
        return;
      }
      setDialog(null);
      toast.success(dialog.mode === 'create' ? `${document.singular} added.` : `${document.singular} updated.`);
    } catch (error) { toast.error(sendEmail && savedOrder ? `${document.singular} saved, but email could not be sent: ${error.message}` : error.message); }
    finally { setSaving(false); setSendingEmail(false); }
  }

  function closePreview() {
    previewRequest.current += 1;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview(null);
  }

  async function previewForm() {
    const requestId = ++previewRequest.current;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview({ loading: true, title: form.company || document.singular });
    const totals = orderTotals(form);
    const items = form.items.filter((item) => String(item.productName || '').trim() && Number(item.quantity) > 0).map((item) => ({
      ...item, ...itemAmounts(item), unit: item.unit || 'Nos.',
    }));
    try {
      const { createSalesDocumentPdf } = await import('../../../utils/salesOrderPdf.js');
      const pdf = await createSalesDocumentPdf({ ...(dialog.mode === 'edit' ? dialog.order : {}), ...form, orderNumber: dialog.mode === 'edit' ? dialog.order.orderNumber : 'Draft preview', items, generalDiscountAmount: totals.generalDiscountAmount, generalDiscountPercent: totals.generalDiscountPercent, taxAmount: totals.taxAmount, amount: totals.amount }, showAmount, token, document.documentType);
      if (requestId !== previewRequest.current) return;
      const url = URL.createObjectURL(pdf.output('blob'));
      previewUrl.current = url;
      setPreview({ url, title: form.company || document.singular });
    } catch (error) {
      if (requestId === previewRequest.current) setPreview({ error: error.message || `Could not create the ${document.singular} preview.`, title: form.company || document.singular });
    }
  }

  async function confirmDelete() {
    try {
      if (isSalesOrder) await api.deleteSalesOrder(token, deleteDialog._id);
      else await api.deleteBillingDocument(token, documentKind, deleteDialog._id);
      setOrders((current) => current.filter((order) => order._id !== deleteDialog._id));
      setDeleteDialog(null);
      toast.success(`${document.singular} deleted.`);
    } catch (error) { toast.error(error.message); }
  }

  async function updateStatus(order, nextStatus) {
    if (nextStatus === order.status || pendingStatuses[order._id]) return;
    setPendingStatuses((current) => ({ ...current, [order._id]: true }));
    try {
      const result = isSalesOrder ? await api.updateSalesOrderStatus(token, order._id, nextStatus) : await api.updateBillingDocumentStatus(token, documentKind, order._id, nextStatus);
      setOrders((current) => current.map((item) => item._id === order._id ? result.order : item));
      toast.success(`${document.singular} status updated.`);
    } catch (error) { toast.error(error.message); }
    finally { setPendingStatuses((current) => { const next = { ...current }; delete next[order._id]; return next; }); }
  }

  function updateItem(index, changes) {
    setForm((current) => ({ ...current, items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item) }));
  }

  function updateGeneralDiscountPercent(value) {
    if (value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100)) return;
    setForm((current) => ({ ...current, generalDiscountPercent: value, generalDiscountAmount: Number((orderTotals({ ...current, generalDiscountPercent: value, generalDiscountMode: 'percent' }).generalDiscountAmount).toFixed(2)), generalDiscountMode: 'percent' }));
  }

  function updateGeneralDiscountAmount(value) {
    if (value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > orderTotals(form).productsAmount)) return;
    setForm((current) => ({ ...current, generalDiscountAmount: value, generalDiscountPercent: orderTotals({ ...current, generalDiscountAmount: value, generalDiscountMode: 'amount' }).generalDiscountPercent, generalDiscountMode: 'amount' }));
  }

  function changeProduct(index, productName) {
    updateItem(index, { productId: '', productCode: '', productName, description: '', unit: '', unitPrice: '', taxRate: 18, discountPercent: 0 });
  }

  function selectProduct(index, productId) {
    const product = products.find((item) => String(item._id) === String(productId));
    if (!product) return;
    const code = product.partCode || product.code || product.name || 'Product';
    updateItem(index, { productId: product._id, productCode: code, productName: code, description: product.description || product.name || '', unit: product.unit || '', unitPrice: Number(product.finalRate ?? product.mrp ?? product.salePrice ?? 0), taxRate: product.taxRate ?? 18, discountPercent: 0 });
  }

  async function exportBulk(event, format = 'excel') {
    event.preventDefault();
    const { dateFrom, dateTo } = exportDates(exportPeriod, customFrom, customTo);
    if (exportPeriod === 'custom' && (!dateFrom || !dateTo)) return toast.error('Select both custom dates.');
    if (dateFrom && dateTo && dateFrom > dateTo) return toast.error('The start date must be on or before the end date.');
    setExporting(true);
    try {
      const params = { page: 1, limit: 100, dateFrom, dateTo };
      const first = await listDocuments(params);
      const allOrders = [...(first.orders || [])];
      const totalPages = first.pagination?.totalPages || 1;
      for (let page = 2; page <= totalPages; page += 1) {
        const result = await listDocuments({ ...params, page });
        allOrders.push(...(result.orders || []));
      }
      if (!allOrders.length) return toast.info(`No ${document.plural} found for those dates.`);
      if (format === 'pdf') {
        const { downloadSalesOrdersPdf } = await import('../../../utils/salesOrderPdf.js');
        await downloadSalesOrdersPdf(allOrders, { dateFrom, dateTo, includeAmounts: showAmount, token, documentType: document.documentType });
      }
      else await downloadSalesOrdersExcel(allOrders, { dateFrom, dateTo, includeAmounts: showAmount, documentType: document.documentType });
      setExportDialog(false);
      toast.success(`Downloaded ${allOrders.length} ${document.plural} as ${format === 'pdf' ? 'PDF' : 'Excel'}.`);
    } catch (error) { toast.error(error.message); }
    finally { setExporting(false); }
  }

  return <div className="crm-content-inner sales-orders-page">
    <div className="section-heading"><div><h1>{document.title}</h1><p>{isSalesOrder ? "Orders are added when a lead reaches Done, converted from accepted quotations, or created directly here." : `Create and manage ${document.plural} with the same product and customer details as sales orders.`}</p></div>{canCreate && <button className="primary-action" type="button" onClick={openCreate}><Plus size={17} />Add {document.singular}</button>}</div>
    <div className="sales-orders-toolbar"><label className="user-search sales-orders-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${document.singular}, company, or product`} /></label><Select className="antd-crm-select sales-orders-status-filter" aria-label="Filter sales orders by status" value={status} onChange={setStatus} options={['All', ...orderStatuses].map((item) => ({ value: item, label: item === 'All' ? 'All statuses' : item }))} optionRender={(option) => <span className={`sales-orders-filter-option status-${String(option.data.value).toLowerCase()}`}><i />{option.data.label}</span>} labelRender={(option) => <span className={`sales-orders-filter-label status-${String(option.value).toLowerCase()}`}><i />{option.label}</span>} /><button className="secondary-action sales-orders-bulk-export" type="button" onClick={() => setExportDialog(true)}><Download size={16} />Bulk export</button></div>
    <div className="sales-orders-table-wrap"><span className="loading-sr-only" role="status">{loading ? `Loading ${document.plural}` : ""}</span><table className="sales-orders-table"><thead><tr><th scope="col">S.No.</th><th>{document.title.slice(0, -1)}</th><th>Date</th><th>Customer</th><th>Lead</th><th>Products</th>{showAmount && <th>Amount</th>}<th>Status</th><th className="actions-heading">Actions</th></tr></thead><tbody>{loading ? <TableSkeletonRows columns={8 + Number(showAmount)} /> : orders.length ? orders.map((order, index) => { const leadOnly = Boolean(order.leadId) && order.source !== 'quotation-accepted'; const productCodes = (order.items || []).map((item) => item.productCode || item.productName).filter(Boolean); return <tr key={order._id} data-record-id={order._id}><td>{index + 1}</td><td><strong className="sales-order-number">{order.orderNumber}</strong><small>{order.source === 'lead-stage' ? 'Created when lead was Done' : order.source === 'lead-action' ? 'Created from lead' : order.source === 'quotation-accepted' ? 'Created from accepted quotation' : `Direct ${document.singular}`}</small></td><td>{formatDisplayDate(order.orderDate || order.createdAt)}</td><td><strong className="sales-order-company">{order.company}</strong><small>{order.contactName || order.email || order.phone || 'No contact details'}</small></td><td>{order.leadId || order.customerLeadId ? order.leadName || order.company || 'Linked lead' : <span className="sales-order-direct">Direct</span>}</td><td>{leadOnly ? '—' : productCodes.length > 1 ? <Tooltip title={productCodes.slice(1).join(', ')}><span className="sales-order-products">{productCodes[0]}…</span></Tooltip> : productCodes[0] || '—'}</td>{showAmount && <td><strong>{leadOnly ? '—' : currency.format(Number(order.amount || 0))}</strong></td>}<td><div onClick={(event) => event.stopPropagation()}><LeadDropdown value={order.status} options={orderStatuses} onChange={(nextStatus) => updateStatus(order, nextStatus)} disabled={!canEdit || Boolean(pendingStatuses[order._id])} loading={Boolean(pendingStatuses[order._id])} ariaLabel={`Status for ${order.orderNumber}`} /></div></td><td><div className="table-actions"><button className="icon-action download" type="button" title={`Export ${document.singular} Excel`} aria-label={`Export ${document.singular} ${order.orderNumber} as Excel`} onClick={() => downloadSalesOrderExcel(order, showAmount, document.documentType).catch((error) => toast.error(error.message))}><Download size={15} /></button><button className="icon-action download" type="button" title={`Download ${document.singular} PDF`} aria-label={`Download ${document.singular} ${order.orderNumber} as PDF`} onClick={async () => { try { const { downloadSalesOrderPdf } = await import("../../../utils/salesOrderPdf.js"); await downloadSalesOrderPdf(order, showAmount, token, document.documentType); } catch (error) { toast.error(error.message); } }}><FileText size={15} /></button>{canEdit && !leadOnly && <button className="icon-action edit" type="button" title={`Edit ${document.singular}`} aria-label={`Edit ${document.singular} ${order.orderNumber}`} onClick={() => openEdit(order)}><Edit3 size={15} /></button>}{canDelete && <button className="icon-action delete" type="button" title={`Delete ${document.singular}`} aria-label={`Delete ${document.singular} ${order.orderNumber}`} onClick={() => setDeleteDialog(order)}><Trash2 size={15} /></button>}</div></td></tr>; }) : <tr><td className="sales-orders-empty" colSpan={8 + Number(showAmount)}>{loading ? `Loading ${document.plural}…` : <><ClipboardList size={22} /><span>No {document.plural} found.</span>{canCreate && <button type="button" onClick={openCreate}>Create a {document.singular}</button>}</>}</td></tr>}</tbody></table></div>

    {dialog && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !saving && setDialog(null)}><form className="user-modal sales-order-modal" onSubmit={submitOrder}><div className="modal-heading"><div><span className="dashboard-kicker">{document.title.slice(0, -1)}</span><h2>{dialog.mode === 'create' ? `Add ${document.singular}` : `Edit ${dialog.order.orderNumber}`}</h2><p>Select a company and person. Products and rates are saved with this {document.singular}.</p></div><button className="modal-close" type="button" aria-label={`Close ${document.singular} form`} disabled={saving} onClick={() => setDialog(null)}><X size={18} /></button></div><div className="modal-fields sales-order-fields">
      {(isSalesOrder || canViewLeads) && <label className="full-field">{isSalesOrder ? "Company *" : "Company lookup"}<Select className="antd-crm-select sales-order-company-select" showSearch optionFilterProp="label" value={form.customerLeadId || savedCompanyOption?.value || undefined} placeholder={loadingCompanies ? 'Loading companies...' : 'Select a company'} loading={loadingCompanies} disabled={dialog.mode === 'edit' && dialog.order.source !== 'manual'} options={companyOptions} popupRender={(menu) => <>{menu}{can(user, 'leads.create') && <button className="dropdown-management-action quotation-add-company" type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => navigate('/leads?create=1')}><Plus size={14} /> Add company</button>}</>} onChange={selectCompany} /></label>}
      <label className="full-field">Person<Select className="antd-crm-select sales-order-company-select" allowClear showSearch optionFilterProp="label" value={selectedPersonKey || undefined} placeholder={!form.customerLeadId ? 'Select a company first' : loadingCompanies ? 'Loading people...' : companyPeople.length ? 'Select a person' : 'No people added to this company'} disabled={!selectedCompany || !companyPeople.length} options={companyPeople.map((person, index) => ({ value: person._id || `legacy-${index}`, label: `${person.name || `Person ${index + 1}`}${person.role ? ` - ${person.role}` : ''}${person.number ? ` - ${person.number}` : ''}` }))} onChange={selectPerson} onClear={() => selectPerson('')} /></label>
      {selectedCompany && <div className="full-field quotation-lead-summary"><strong>Company details</strong><div><span><small>Company</small>{selectedCompany.company || 'Not provided'}</span><span><small>Company type</small>{selectedCompany.customerType || 'Not provided'}</span><span><small>Address</small>{[selectedCompany.address1, selectedCompany.address2, selectedCompany.area, selectedCompany.city, selectedCompany.state].filter(Boolean).join(', ') || 'Not provided'}</span><span><small>People</small>{companyPeople.length}</span></div></div>}
      <label>Person name<input maxLength={120} value={form.contactName} onChange={(event) => setForm({ ...form, contactName: event.target.value, contactPersonId: '', contactPersonKey: '' })} placeholder="Taken from selected person" /></label>
      <label>Company name<input required maxLength={120} value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} placeholder="Taken from selected company" /></label>
      <label>Email<input type="email" maxLength={160} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="name@company.com" /></label>
      <label>Phone<input maxLength={30} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="Phone number" /></label>
      <label>{isSalesOrder ? "Order date" : `${document.title.slice(0, -1)} date`}<input type="date" required value={form.orderDate} onChange={(event) => setForm({ ...form, orderDate: event.target.value })} /></label>
      <label>Status<LeadDropdown value={form.status} options={orderStatuses} onChange={(status) => setForm({ ...form, status })} ariaLabel={`${document.title.slice(0, -1)} status`} /></label>
      <label className="full-field">Address<textarea maxLength={500} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} placeholder="Billing or delivery address" /></label>
      <div className="full-field sales-order-items"><div className="sales-order-items-heading"><strong>Products *</strong></div><div className="sales-order-item-labels"><span>Product</span><span>Description</span><span>Qty</span><span>Rate</span><span>GST %</span><span>Discount %</span><span>Amount</span></div>{form.items.map((item, index) => <div className="sales-order-item" key={index}><AutoComplete className="antd-crm-select sales-order-product-select" value={item.productName || ''} placeholder={loadingProducts ? 'Loading products...' : 'Select or type product'} options={productOptions} filterOption={(input, option) => option.searchText.includes(input.toLowerCase())} optionRender={(option) => <div className="quotation-product-option" title={option.data.description}><strong>{option.data.label}</strong><small>{option.data.description || 'Product Master'} · {currency.format(option.data.price)}</small></div>} onChange={(value) => changeProduct(index, value)} onSelect={(_value, option) => selectProduct(index, option.productId)} aria-label={`Product ${index + 1} name`} /><input className="sales-order-description" maxLength={1000} value={item.description || ''} onChange={(event) => updateItem(index, { description: event.target.value })} placeholder="Description" aria-label={`Product ${index + 1} description`} /><input className="sales-order-quantity" min="0.01" step="any" required type="number" value={item.quantity} onChange={(event) => updateItem(index, { quantity: event.target.value })} placeholder="Qty" aria-label={`Product ${index + 1} quantity`} /><input className="sales-order-rate" min="0" step="any" required type="number" value={item.unitPrice} onChange={(event) => updateItem(index, { unitPrice: event.target.value })} placeholder="Rate" aria-label={`Product ${index + 1} rate`} /><input className="sales-order-tax" min="0" max="100" step="any" type="number" value={item.taxRate} onChange={(event) => updateItem(index, { taxRate: event.target.value })} placeholder="GST" aria-label={`Product ${index + 1} GST percentage`} /><input className="sales-order-discount" min="0" max="100" step="any" type="number" value={item.discountPercent ?? 0} onChange={(event) => updateItem(index, { discountPercent: event.target.value })} placeholder="Discount" aria-label={`Product ${index + 1} discount percentage`} /><span className="sales-order-line-total">{currency.format(itemAmounts(item).lineTotal)}</span>{form.items.length > 1 && <button className="icon-action delete" type="button" aria-label={`Remove product ${index + 1}`} onClick={() => setForm((current) => ({ ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }))}><X size={14} /></button>}</div>)}<div className="sales-order-product-footer"><button className="secondary-action sales-order-add-product" type="button" onClick={() => setForm((current) => ({ ...current, items: [...current.items, emptyItem()] }))}><Plus size={14} />Add product</button></div></div>
      <div className="full-field quotation-totals sales-document-totals"><span>Products total <strong>{currency.format(currentTotals.productsAmount)}</strong></span><span>Freight / Packing <strong>+ {currency.format(Number(form.freightPacking) || 0)}</strong></span><span>General discount ({currentTotals.generalDiscountPercent}%) <strong>- {currency.format(currentTotals.generalDiscountAmount)}</strong></span><span>Taxable total <strong>{currency.format(currentTotals.taxable)}</strong></span><span>GST tax <strong>+ {currency.format(currentTotals.taxAmount)}</strong></span><span className="quotation-total">Grand total <strong>{currency.format(currentTotals.amount)}</strong></span></div>
      <div className="full-field quotation-final-discount"><label>General discount %<input aria-label="General discount percentage" min="0" max="100" step="any" type="number" value={form.generalDiscountMode === 'amount' ? currentTotals.generalDiscountPercent : form.generalDiscountPercent} onFocus={(event) => event.target.select()} onChange={(event) => updateGeneralDiscountPercent(event.target.value)} /></label><label>General discount amount<input aria-label="General discount amount" min="0" step="any" type="number" value={form.generalDiscountMode === 'percent' ? currentTotals.generalDiscountAmount : form.generalDiscountAmount} onFocus={(event) => event.target.select()} onChange={(event) => updateGeneralDiscountAmount(event.target.value)} /></label></div>
      <label>Freight / packing<input min="0" step="any" type="number" value={form.freightPacking} onChange={(event) => setForm({ ...form, freightPacking: event.target.value })} /></label>
      <label className="full-field">Notes<textarea maxLength={3000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder={`Optional notes for this ${document.singular}`} /></label>
    </div><div className="modal-footer quotation-form-footer"><div className="quotation-form-actions"><button className="secondary-action quotation-preview-button" type="button" disabled={saving} onClick={previewForm}><Eye size={16} />Preview</button><LoadingButton loading={saving && !sendingEmail} loadingText="Saving…" disabled={saving}>Save</LoadingButton><Dropdown placement="topRight" trigger={['click']} overlayClassName="quotation-action-dropdown" menu={{ items: [{ key: 'email', icon: <Mail size={15} />, label: 'Email' }, { key: 'whatsapp', icon: <MessageCircle size={15} />, label: 'WhatsApp', disabled: true }], onClick: ({ key }) => { if (key === 'email') emailSubmitRef.current?.click(); } }}><button className="primary-action quotation-send-button" type="button" disabled={saving}><Send size={16} />{sendingEmail ? 'Sending…' : 'Send'}</button></Dropdown><button ref={emailSubmitRef} type="submit" data-send-email="true" hidden aria-hidden="true" tabIndex={-1} /></div></div></form></div>}

    {preview && <div className="modal-backdrop quotation-preview-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closePreview()}><div className="user-modal quotation-preview-modal" role="dialog" aria-modal="true" aria-label={`${document.singular} preview for ${preview.title}`}><button className="modal-close" type="button" aria-label="Close preview" onClick={closePreview}><X size={18} /></button><div className="quotation-preview-content">{preview.loading ? <div className="quotation-preview-state"><LoaderCircle className="quotation-search-spinner" size={22} />Preparing preview…</div> : preview.error ? <div className="quotation-preview-state" role="alert">{preview.error}</div> : <iframe title={`${document.singular} PDF preview`} src={`${preview.url}#toolbar=0&navpanes=0`} />}</div></div></div>}

    {exportDialog && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !exporting && setExportDialog(false)}><form className="user-modal sales-orders-export-modal" onSubmit={exportBulk}><div className="modal-heading"><div><span className="dashboard-kicker">{document.title}</span><h2>Bulk export</h2><p>Download every {document.singular} in the selected date range as a PDF or Excel file.</p></div><button className="modal-close" type="button" aria-label="Close bulk export" disabled={exporting} onClick={() => setExportDialog(false)}><X size={18} /></button></div><div className="sales-orders-export-fields"><label>Date range<Select className="antd-crm-select" value={exportPeriod} onChange={setExportPeriod} options={exportPeriods} aria-label="Choose export date range" /></label>{exportPeriod === 'custom' && <div className="sales-orders-custom-dates"><label>From<input type="date" required value={customFrom} max={customTo || undefined} onChange={(event) => setCustomFrom(event.target.value)} /></label><label>To<input type="date" required value={customTo} min={customFrom || undefined} onChange={(event) => setCustomTo(event.target.value)} /></label></div>}</div><div className="modal-footer"><button className="secondary-action" type="button" disabled={exporting} onClick={() => setExportDialog(false)}>Cancel</button><button className="secondary-action" type="button" disabled={exporting} onClick={(event) => exportBulk(event, "pdf")}><FileText size={16} />Download PDF</button><LoadingButton loading={exporting} loadingText="Exporting…"><Download size={16} />Export Excel</LoadingButton></div></form></div>}
    {deleteDialog && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDeleteDialog(null)}><div className="confirm-modal"><div className="confirm-icon"><Trash2 size={20} /></div><h2>Delete this {document.singular}?</h2><p>This will permanently remove <strong>{deleteDialog.orderNumber}</strong> for {deleteDialog.company}.</p><div className="modal-footer"><button className="secondary-action" type="button" onClick={() => setDeleteDialog(null)}>Cancel</button><button className="danger-action" type="button" onClick={confirmDelete}>Delete {document.singular}</button></div></div></div>}
  </div>;
}

export default SalesOrdersWorkspace;
