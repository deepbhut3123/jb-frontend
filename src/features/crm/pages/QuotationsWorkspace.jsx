import { useEffect, useMemo, useRef, useState } from "react";
import { AutoComplete, Dropdown, Select, Tooltip } from "antd";
import dayjs from "dayjs";
import { toast } from "react-toastify";
import { Copy, CopyPlus, Download, Edit3, Eye, LoaderCircle, Mail, MessageCircle, MoreHorizontal, Phone, Plus, Search, Send, StickyNote, Trash2, X } from "lucide-react";
import { api, getSession } from "../../../services/api.js";
import { can, isAdministrator } from "../../../utils/permissions.js";
import { AntDatePicker, LeadDropdown, PhoneLink } from "../CrmControls.jsx";
import { formatDisplayDate } from "../CrmUtils.jsx";
import { navigate } from '../../../utils/navigation.js';
import useInfiniteScroll from '../../../hooks/useInfiniteScroll.js';
import LoadingButton from '../../../components/LoadingButton.jsx';
import TableSkeletonRows from '../../../components/TableSkeletonRows.jsx';
import { quotationItemUnit } from '../../../utils/quotationUnit.js';

const quotationStatuses = ["Draft", "Sent", "Accepted", "Rejected"];

const emptyItem = { productId: "", productName: "", description: "", unit: "Nos.", quantity: 1, unitPrice: "", taxRate: 18, discountPercent: 0, discountAmount: 0, discountMode: "percent" };
const emptyForm = { leadId: "", contactPersonId: "", contactPersonKey: "", contactName: "", contactRole: "", company: "", email: "", phone: "", notes: "", freightPacking: 0, generalDiscountPercent: 0, generalDiscountAmount: 0, generalDiscountMode: "percent", items: [emptyItem], quotationDate: dayjs().format("YYYY-MM-DD"), status: "Draft", revisedFromId: "" };

function indianMobileDigits(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 10);
}

function savedQuotationItem(item) {
  return { productId: item.productId || "", productName: item.productCode || item.productName || "", description: item.description ?? item.productName ?? "", unit: item.unit || "Nos.", quantity: item.quantity, unitPrice: item.unitPrice ?? "", taxRate: item.taxRate ?? 18, discountPercent: item.discountPercent || 0, discountAmount: item.discountAmount || 0, discountMode: "percent" };
}

function formatCurrency(value) {
  return `Rs. ${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
}

function formatPercent(value) {
  return Number(Number(value || 0).toFixed(2)).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function quotationNumber(quotation) {
  const year = quotation.quotationYear || new Date(quotation.quotationDate || quotation.createdAt || Date.now()).getFullYear();
  const serial = quotation.serialNumber || 1;
  const initial = String(quotation.creatorInitial || quotation.createdByName || "J").trim().charAt(0).toUpperCase();
  const revision = Number(quotation.revisionNumber || 0) > 0 ? `/R${quotation.revisionNumber}` : "";
  return `JB/QTN/${year}/${serial}/${initial}${revision}`;
}

function quotationItemDescription(item) {
  return item.description || item.productName || "Product";
}

function quotationItemValue(item, productById) {
  const product = productById.get(String(item.productId)) || {};
  return item.productCode || product.partCode || product.code || product.name || item.productName || "Product";
}
function quotationConvertedAmount(quotation, productById) {
  return (quotation.items || []).reduce((total, item) => {
    const convertedUnitPrice = Number(productById.get(String(item.productId))?.convertedAmount ?? 0);
    return total + convertedUnitPrice * Number(item.quantity || 0);
  }, 0);
}

function quotationItemRate(item) {
  const quantity = Number(item.quantity || 0);
  const amount = Number(item.lineTotal ?? item.lineSubtotal ?? (quantity * Number(item.unitPrice || 0)));
  return quantity > 0 ? amount / quantity : Number(item.unitPrice || 0);
}

function quotationProductsText(quotation, productById) {
  return (quotation.items || []).map((item) => `${quotationItemValue(item, productById)} × ${item.quantity}`).join(" · ");
}

function quotationMarginsText(quotation, productById) {
  return (quotation.items || []).map((item) => `${Number(productById.get(String(item.productId))?.marginPercent || 0).toLocaleString("en-IN")}%`).join(" · ");
}

function QuotationListTooltip({ heading, rows }) {
  return <div style={{ display: "grid", gap: 0 }}><strong style={{ display: "block", margin: "0 0 7px", paddingBottom: "7px", borderBottom: "1px solid rgba(255, 255, 255, .22)", color: "#fff", fontSize: ".7rem", letterSpacing: ".03em", lineHeight: 1.2, textTransform: "uppercase" }}>{heading}</strong>{rows.map((row, index) => <span key={`${row}-${index}`} style={{ display: "block", padding: "5px 0", borderTop: index ? "1px solid rgba(255, 255, 255, .12)" : "none", color: "#e9e8f5", fontSize: ".73rem", lineHeight: 1.4 }}>{row}</span>)}</div>;
}

function revisionChanges(current, previous) {
  if (!previous) return ["Original quotation created"];
  const changes = [];
  if (Number(current.generalDiscountPercent || 0) !== Number(previous.generalDiscountPercent || 0)) changes.push(`General discount changed from ${formatPercent(previous.generalDiscountPercent)}% to ${formatPercent(current.generalDiscountPercent)}%`);
  if (Number(current.freightPacking || 0) !== Number(previous.freightPacking || 0)) changes.push(`Freight / Packing changed from ${formatCurrency(previous.freightPacking)} to ${formatCurrency(current.freightPacking)}`);
  if (Number(current.amount || 0) !== Number(previous.amount || 0)) changes.push(`Total changed from ${formatCurrency(previous.amount)} to ${formatCurrency(current.amount)}`);
  if (current.status !== previous.status) changes.push(`Status changed from ${previous.status} to ${current.status}`);
  if (current.contactName !== previous.contactName || current.contactRole !== previous.contactRole || current.company !== previous.company || current.email !== previous.email || current.phone !== previous.phone) changes.push("Company or person details updated");
  const itemSnapshot = (quotation) => JSON.stringify((quotation.items || []).map((item) => ({ productId: String(item.productId), productName: item.productName || "", description: item.description || "", quantity: Number(item.quantity), unitPrice: Number(item.unitPrice), taxRate: Number(item.taxRate || 0), discountAmount: Number(item.discountAmount || 0) })).sort((a, b) => `${a.productId}-${a.productName}`.localeCompare(`${b.productId}-${b.productName}`)));
  if (itemSnapshot(current) !== itemSnapshot(previous)) changes.push("Product details or pricing updated");
  return changes.length ? changes : ["Revision saved without pricing changes"];
}

function QuotationsPanel({ quotations, setQuotations, leads, token, products }) {
  const permissionUser = getSession()?.user;
  const canCreate = can(permissionUser, 'quotations.create');
  const canEdit = can(permissionUser, 'quotations.edit');
  const canDelete = can(permissionUser, 'quotations.delete');
  const canCreateSalesOrder = can(permissionUser, 'salesOrders.create');
  const canCreateProformaInvoice = can(permissionUser, 'proformaInvoices.create');
  const canCreateInvoice = can(permissionUser, 'invoices.create');
  const canViewAll = can(permissionUser, 'quotations.viewAll');
  const showMargin = isAdministrator(permissionUser);
  const [dialog, setDialog] = useState(null);
  const [preview, setPreview] = useState(null);
  const previewUrl = useRef(null);
  const previewRequest = useRef(0);
  const [filter, setFilter] = useState("All");
  const [listVersion, setListVersion] = useState(0);
  const [dateRange, setDateRange] = useState("all");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("lookup") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const savingRef = useRef(false);
  const emailSubmitRef = useRef(null);
  const searchRequestId = useRef(0);
  const tableWrapRef = useRef(null);
  const [pendingStatuses, setPendingStatuses] = useState({});
  const [pendingDownloads, setPendingDownloads] = useState({});
  const [pendingConversions, setPendingConversions] = useState({});
  const [priceSuggestions, setPriceSuggestions] = useState({});
  const [form, setForm] = useState(emptyForm);
  const handledDeepLink = useRef(false);
  const loadMoreRef = useInfiniteScroll({
    rootRef: tableWrapRef,
    hasMore: page < pagination.totalPages,
    loading: searching,
    onLoadMore: () => setPage((current) => current + 1),
  });
  const selectedLead = useMemo(() => leads.find((lead) => String(lead._id) === String(form.leadId)) || null, [form.leadId, leads]);
  const selectedLeadPeople = selectedLead?.companyPersons || [];
  const productOptions = useMemo(() => products.filter((product) => product.isActive !== false).map((product) => {
    const code = product.partCode || product.code || product.name || "Product";
    const description = product.description || product.name || "No description available";
    const price = Number(product.finalRate ?? product.mrp ?? product.salePrice ?? 0);
    return { value: code, label: code, productId: product._id, description, price, searchText: `${code} ${description} ${product.brand || ""} ${price}` };
  }), [products]);
  const productById = useMemo(() => new Map(products.map((product) => [String(product._id), product])), [products]);
  const quotationGroups = useMemo(() => {
    const grouped = new Map();
    quotations.forEach((quotation) => {
      const rootId = String(quotation.revisionRoot || quotation._id);
      if (!grouped.has(rootId)) grouped.set(rootId, []);
      grouped.get(rootId).push(quotation);
    });
    return [...grouped.entries()].map(([rootId, revisions]) => {
      const orderedRevisions = revisions.sort((a, b) => Number(a.revisionNumber || 0) - Number(b.revisionNumber || 0));
      return { rootId, revisions: orderedRevisions, latest: orderedRevisions.at(-1) };
    }).sort((a, b) => new Date(b.latest.createdAt) - new Date(a.latest.createdAt));
  }, [quotations]);
  const showTableSkeleton = searching && page === 1;
  useEffect(() => () => {
    previewRequest.current += 1;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const params = { page, limit: 10, status: filter };
    if (dateRange !== "all") {
      if (dateRange === "month") { params.dateFrom = dayjs().startOf("month").format("YYYY-MM-DD"); params.dateTo = dayjs().add(1, "month").startOf("month").format("YYYY-MM-DD"); }
      else if (dateRange === "lastMonth") { params.dateFrom = dayjs().subtract(1, "month").startOf("month").format("YYYY-MM-DD"); params.dateTo = dayjs().startOf("month").format("YYYY-MM-DD"); }
      else if (dateRange === "lastYear") { params.dateFrom = dayjs().subtract(1, "year").startOf("year").format("YYYY-MM-DD"); params.dateTo = dayjs().startOf("year").format("YYYY-MM-DD"); }
      else if (dateRange === "today") { params.dateFrom = dayjs().format("YYYY-MM-DD"); params.dateTo = dayjs().add(1, "day").format("YYYY-MM-DD"); }
      else { params.dateFrom = dayjs().subtract(Number(dateRange) - 1, "day").format("YYYY-MM-DD"); params.dateTo = dayjs().add(1, "day").format("YYYY-MM-DD"); }
    }
    if (debouncedSearch) params.search = debouncedSearch;
    const currentRequest = ++searchRequestId.current;
    setSearching(true);
    api.quotations(token, params, { background: true }).then((response) => {
      if (currentRequest !== searchRequestId.current) return;
      setQuotations((current) => page === 1 ? (response.quotations || []) : [...current, ...(response.quotations || []).filter((quotation) => !current.some((item) => String(item._id) === String(quotation._id)))]);
      setPagination(response.pagination || { total: response.quotations?.length || 0, totalPages: 1 });
    }).catch((error) => currentRequest === searchRequestId.current && toast.error(error.message)).finally(() => { if (currentRequest === searchRequestId.current) setSearching(false); });
  }, [dateRange, debouncedSearch, filter, listVersion, page, setQuotations, token]);
  function refreshList() { setPage(1); setListVersion((current) => current + 1); }
  function commitQuotations(updater) {
    setQuotations((current) => {
      const next = typeof updater === "function" ? updater(current) : updater;
      return next;
    });
  }

  function applyLead(leadId, base = emptyForm) {
    const lead = leads.find((item) => String(item._id) === String(leadId));
    if (!lead) return { ...base, leadId, contactPersonId: "", contactPersonKey: "", contactRole: "" };
    return { ...base, leadId, contactPersonId: "", contactPersonKey: "", contactName: "", contactRole: "", company: lead.company === "N/A" ? "" : lead.company || "", email: "", phone: "" };
  }

  function applyPerson(contactPersonId) {
    setForm((current) => {
      const lead = leads.find((item) => String(item._id) === String(current.leadId));
      const person = lead?.companyPersons?.find((item, index) => String(item._id || `legacy-${index}`) === String(contactPersonId));
      if (!person) return { ...current, contactPersonId: "", contactPersonKey: "", contactName: "", contactRole: "", email: "", phone: "" };
      return {
        ...current,
        contactPersonId: person._id || "",
        contactPersonKey: contactPersonId,
        contactName: person.name || "",
        contactRole: person.role || person.designation || "",
        email: person.email || "",
        phone: indianMobileDigits(person.number || person.contactNumber),
      };
    });
  }

  function openCreate(leadId = "") {
    setForm(applyLead(leadId, emptyForm));
    setDialog({ mode: "create" });
  }

  function formFromQuotation(quotation, overrides = {}) {
    const lead = leads.find((item) => String(item._id) === String(quotation.leadId));
    const savedPersonId = lead?.companyPersons?.some((person) => String(person._id) === String(quotation.contactPersonId)) ? quotation.contactPersonId : "";
    return { leadId: quotation.leadId || "", contactPersonId: savedPersonId, contactPersonKey: savedPersonId, contactName: quotation.contactName || "", contactRole: quotation.contactRole || "", company: quotation.company || "", email: quotation.email || "", phone: indianMobileDigits(quotation.phone), notes: quotation.notes || "", freightPacking: quotation.freightPacking || 0, generalDiscountPercent: Number(Number(quotation.generalDiscountPercent || 0).toFixed(2)), generalDiscountAmount: quotation.generalDiscountAmount || 0, generalDiscountMode: "percent", items: quotation.items?.length ? quotation.items.map(savedQuotationItem) : [{ ...emptyItem }], quotationDate: quotation.quotationDate?.slice(0, 10) || quotation.createdAt?.slice(0, 10) || dayjs().format("YYYY-MM-DD"), status: quotation.status || "Draft", revisedFromId: "", ...overrides };
  }

  function openEdit(quotation) {
    setForm(formFromQuotation(quotation));
    setDialog({ mode: "edit", quotation });
  }

  function openCopy(quotation) {
    setForm(formFromQuotation(quotation, { quotationDate: dayjs().format("YYYY-MM-DD"), status: "Draft", revisedFromId: "" }));
    setDialog({ mode: "copy", quotation });
  }

  function openRevision(quotation) {
    setForm(formFromQuotation(quotation, { quotationDate: dayjs().format("YYYY-MM-DD"), status: "Draft", revisedFromId: quotation._id }));
    setDialog({ mode: "revise", quotation });
  }

  function quotationActionItems(quotation) {
    return [
      { key: "preview", icon: <Eye size={15} />, label: "Preview quotation" },
      canCreate && { key: "copy", icon: <Copy size={15} />, label: "Duplicate quotation" },
      canCreate && { key: "revise", icon: <CopyPlus size={15} />, label: "Create revision", disabled: !quotation.leadId },
      canEdit && { key: "edit", icon: <Edit3 size={15} />, label: "Edit quotation" },
    ].filter(Boolean);
  }

  function handleQuotationAction(action, quotation) {
    if (action === "preview") openPreview(quotation);
    else if (action === "copy") openCopy(quotation);
    else if (action === "revise") openRevision(quotation);
    else if (action === "edit") openEdit(quotation);
  }

  useEffect(() => {
    if (handledDeepLink.current || !leads.length) return;
    const params = new URLSearchParams(window.location.search);
    const leadId = params.get("leadId");
    const lead = leads.find((item) => String(item._id) === leadId);
    if (params.get("create") === "1" && leadId && lead) {
      handledDeepLink.current = true;
      setForm({ ...emptyForm, leadId, contactPersonId: "", contactPersonKey: "", contactName: "", contactRole: "", company: lead.company === "N/A" ? "" : lead.company || "", email: "", phone: "" });
      setDialog({ mode: "create" });
      window.history.replaceState({}, "", "/quotations");
    }
  }, [leads]);

  async function updateStatus(quotation, status) {
    const id = quotation._id;
    if (pendingStatuses[id] || status === quotation.status) return;
    setPendingStatuses((current) => ({ ...current, [id]: status }));
    try {
      const result = await api.updateQuotationStatus(token, id, status);
      commitQuotations((current) => current.map((item) => item._id === id ? result.quotation : item));
      refreshList();
      toast.success("Quotation status updated.");
    } catch (error) { toast.error(error.message); }
    finally { setPendingStatuses((current) => { const next = { ...current }; delete next[id]; return next; }); }
  }

  async function convertQuotationDocument(quotation, target) {
    if (pendingConversions[quotation._id]) return;
    setPendingConversions((current) => ({ ...current, [quotation._id]: true }));
    try {
      let result;
      if (target === 'salesOrder') {
        result = await api.createSalesOrder(token, { quotationId: quotation._id });
        commitQuotations((current) => current.map((item) => String(item._id) === String(quotation._id)
          ? { ...item, conversionStage: item.invoiceId ? 'invoice' : item.proformaInvoiceId ? 'proforma' : 'salesOrder', salesOrderId: result.order._id }
          : item));
      } else if (target === 'proforma') {
        result = await api.createBillingDocument(token, 'proformaInvoices', { quotationId: quotation._id });
        commitQuotations((current) => current.map((item) => String(item._id) === String(quotation._id)
          ? { ...item, conversionStage: item.invoiceId ? 'invoice' : 'proforma', proformaInvoiceId: result.order._id }
          : item));
      } else if (target === 'invoice') {
        result = await api.createBillingDocument(token, 'invoices', { quotationId: quotation._id });
        commitQuotations((current) => current.map((item) => String(item._id) === String(quotation._id)
          ? { ...item, conversionStage: 'invoice', invoiceId: result.order._id }
          : item));
      }
      toast.success(result?.alreadyExists ? `${target === 'salesOrder' ? 'Sales order' : target === 'proforma' ? 'Proforma invoice' : 'Invoice'} already exists.` : `${target === 'salesOrder' ? 'Sales order' : target === 'proforma' ? 'Proforma invoice' : 'Invoice'} created.`);
    } catch (error) { toast.error(error.message); }
    finally { setPendingConversions((current) => { const next = { ...current }; delete next[quotation._id]; return next; }); }
  }

  async function productsForQuotation(quotation) {
    const ids = [...new Set((quotation.items || []).map((item) => String(item.productId || '')).filter(Boolean))];
    const codes = [...new Set((quotation.items || []).map((item) => String(item.productCode || item.productName || '').trim().toUpperCase()).filter(Boolean))];
    if (!ids.length && !codes.length) return products;
    const response = await api.products(token, { ids: ids.join(','), codes: codes.join(','), limit: 1000 });
    const currentProducts = [...products, ...(response.products || [])];
    const foundIds = new Set(currentProducts.map((product) => String(product._id)));
    const missingCodes = [...new Set((quotation.items || [])
      .filter((item) => item.productId && !foundIds.has(String(item.productId)))
      .map((item) => String(item.productCode || item.productName || '').trim().toUpperCase())
      .filter(Boolean))];
    if (!missingCodes.length) return currentProducts;
    const searchResults = await Promise.all(missingCodes.map((code) => api.products(token, { search: code, limit: 100 })));
    return [...currentProducts, ...searchResults.flatMap((result, index) => (result.products || [])
      .filter((product) => [product.partCode, product.code].some((value) => String(value || '').trim().toUpperCase() === missingCodes[index])))];
  }

  async function submitQuotation(event) {
    event.preventDefault();
    const sendEmail = event.nativeEvent.submitter?.dataset.sendEmail === "true";
    if (sendEmail && !form.email.trim()) return toast.error("Add a recipient email address before sending.");
    if (form.phone && !/^\d{10}$/.test(form.phone)) return toast.error("Enter a valid 10-digit mobile number.");
    const invalidCustomItem = form.items.find((item) => !item.productId && (!item.productName.trim() || item.unitPrice === "" || !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0));
    if (invalidCustomItem) return toast.error("Enter a product name and valid rate for each custom quotation product.");
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSendingEmail(sendEmail);
    let savedQuotation = false;
    try {
      const payload = { ...form, phone: form.phone ? `+91${form.phone}` : "", generalDiscountPercent: effectiveGeneralDiscountPercent, generalDiscountAmount: generalDiscount, items: form.items.map((item) => ({ productId: item.productId, productName: item.productName, description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, taxRate: item.taxRate, discountPercent: itemEffectiveDiscountPercent(item), discountAmount: itemDiscount(item), discountMode: item.discountMode })) };
      const result = dialog.mode === "edit" ? await api.updateQuotation(token, dialog.quotation._id, payload) : await api.createQuotation(token, payload);
      commitQuotations((current) => dialog.mode === "edit" ? current.map((item) => item._id === result.quotation._id ? result.quotation : item) : [result.quotation, ...current]);
      savedQuotation = true;
      if (sendEmail) {
        setDialog({ mode: "edit", quotation: result.quotation });
        const lead = leads.find((item) => String(item._id) === String(result.quotation.leadId)) || result.quotation.leadAddress;
        const [{ createQuotationPdf }, { settings: bankDetails }, currentProducts] = await Promise.all([
          import("../../../utils/quotationPdf.js"),
          api.bankSettings(token),
          productsForQuotation(result.quotation),
        ]);
        const pdf = await createQuotationPdf({ quotation: result.quotation, lead, products: currentProducts, bankDetails });
        const sent = await api.sendQuotationEmail(token, result.quotation._id, pdf.output("blob"));
        commitQuotations((current) => current.map((item) => item._id === sent.quotation._id ? sent.quotation : item));
        setDialog(null);
        toast.success(sent.message);
        return;
      }
      const message = dialog.mode === "revise" ? "Revised quotation created." : dialog.mode === "copy" ? "Quotation duplicated successfully." : dialog.mode === "create" ? "Quotation added successfully." : "Quotation updated successfully.";
      setDialog(null);
      toast.success(message);
    } catch (error) { toast.error(sendEmail && savedQuotation ? `Quotation saved, but email could not be sent: ${error.message}` : error.message); }
    finally { if (savedQuotation) refreshList(); savingRef.current = false; setSaving(false); setSendingEmail(false); }
  }

  async function deleteQuotation() {
    try {
      await api.deleteQuotation(token, dialog.quotation._id);
      commitQuotations((current) => current.filter((item) => item._id !== dialog.quotation._id));
      refreshList();
      setDialog(null);
      toast.success("Quotation deleted successfully.");
    } catch (error) { toast.error(error.message); }
  }

  async function saveQuotationNotes() {
    if (saving || !dialog?.quotation) return;
    setSaving(true);
    try {
      const result = await api.updateQuotationNotes(token, dialog.quotation._id, dialog.notes);
      commitQuotations((current) => current.map((item) => item._id === result.quotation._id ? result.quotation : item));
      setDialog(null);
      toast.success("Quotation notes saved.");
    } catch (error) { toast.error(error.message); }
    finally { setSaving(false); }
  }

  async function downloadPdf(quotation) {
    if (pendingDownloads[quotation._id]) return;
    setPendingDownloads((current) => ({ ...current, [quotation._id]: true }));
    try {
      const lead = leads.find((item) => String(item._id) === String(quotation.leadId)) || quotation.leadAddress;
      const [{ downloadQuotationPdf }, { settings: bankDetails }, currentProducts] = await Promise.all([
        import("../../../utils/quotationPdf.js"),
        api.bankSettings(token),
        productsForQuotation(quotation),
      ]);
      await downloadQuotationPdf({ quotation, lead, products: currentProducts, bankDetails });
      toast.success("Quotation PDF downloaded.");
    } catch (error) {
      toast.error(error.message || "Could not create the quotation PDF.");
    } finally {
      setPendingDownloads((current) => { const next = { ...current }; delete next[quotation._id]; return next; });
    }
  }

  function closePreview() {
    previewRequest.current += 1;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview(null);
  }

  async function openPreview(quotation) {
    const requestId = ++previewRequest.current;
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview({ loading: true, title: quotation.company || "Quotation" });
    try {
      const lead = leads.find((item) => String(item._id) === String(quotation.leadId)) || quotation.leadAddress;
      const [{ createQuotationPdf }, { settings: bankDetails }, currentProducts] = await Promise.all([
        import("../../../utils/quotationPdf.js"),
        api.bankSettings(token),
        productsForQuotation(quotation),
      ]);
      const doc = await createQuotationPdf({ quotation, lead, products: currentProducts, bankDetails });
      if (requestId !== previewRequest.current) return;
      const url = URL.createObjectURL(doc.output("blob"));
      previewUrl.current = url;
      setPreview({ url, title: quotation.company || "Quotation" });
    } catch (error) {
      if (requestId === previewRequest.current) setPreview({ error: error.message || "Could not create the quotation preview.", title: quotation.company || "Quotation" });
    }
  }

  function previewForm() {
    const items = form.items.filter((item) => item.productName.trim() && Number(item.quantity) > 0).map((item) => {
      const product = productById.get(String(item.productId));
      const lineSubtotal = Number((itemSubtotal(item)).toFixed(2));
      const discountAmount = Number(itemDiscount(item).toFixed(2));
      return {
        ...item,
        productCode: product?.partCode || product?.code || "",
        unit: quotationItemUnit(item, product),
        unitPrice: itemUnitPrice(item),
        taxRate: Number(product?.taxRate ?? item.taxRate ?? 0),
        lineSubtotal,
        discountAmount,
        lineTotal: Number((lineSubtotal - discountAmount).toFixed(2)),
      };
    });
    openPreview({
      ...(dialog.mode === "edit" ? dialog.quotation : {}),
      ...form,
      preview: dialog.mode !== "edit",
      phone: form.phone ? `+91${form.phone}` : "",
      items,
      generalDiscountAmount: Number(generalDiscount.toFixed(2)),
      freightPacking: Number(freightPacking.toFixed(2)),
      amount: Number(quotationTotal.toFixed(2)),
    });
  }

  function updateItem(index, changes) {
    setForm((current) => ({ ...current, items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item) }));
  }

  async function selectProduct(index, productId) {
    const product = products.find((entry) => String(entry._id) === String(productId));
    if (!product) return;
    const catalogPrice = Number(product.finalRate ?? product.mrp ?? product.salePrice ?? 0);
    updateItem(index, { productId, productName: product.partCode || product.code || product.name || "Product", description: product.description || product.name || "", unit: product.unit || "Nos.", unitPrice: catalogPrice, taxRate: product.taxRate ?? 0 });
    if (!form.leadId) return;
    try {
      const { suggestions = [] } = await api.quotationPriceSuggestion(token, form.leadId, productId, product.partCode || product.code || product.name || '');
      setPriceSuggestions((current) => ({ ...current, [index]: suggestions.filter((suggestion) => suggestion.unitPrice <= catalogPrice) }));
    } catch (error) { toast.error(error.message); }
  }

  function applySuggestedPrice(index, suggestedPrice) {
    const catalogPrice = itemUnitPrice(form.items[index]);
    const discountPercent = catalogPrice > 0 ? Number((((catalogPrice - suggestedPrice) / catalogPrice) * 100).toFixed(2)) : 0;
    updateItem(index, { discountPercent, discountAmount: 0, discountMode: "percent", rateInput: suggestedPrice.toFixed(2) });
  }

  function typeCustomProduct(index, productName) {
    updateItem(index, { productId: "", productName, unit: "Nos.", unitPrice: "", taxRate: 18 });
  }

  function changeProduct(index, productName) {
    const catalogOption = productOptions.find((option) => option.value === productName);
    if (catalogOption) selectProduct(index, catalogOption.productId);
    else typeCustomProduct(index, productName);
  }

  function itemUnitPrice(item) {
    const product = products.find((entry) => String(entry._id) === String(item.productId));
    return Number((product ? product.finalRate ?? product.mrp ?? product.salePrice : item.unitPrice) || 0);
  }

  function itemSubtotal(item) {
    return Number(item.quantity || 0) * itemUnitPrice(item);
  }

  function itemDiscount(item) {
    const subtotal = itemSubtotal(item);
    return item.discountMode === "amount"
      ? Math.min(Math.max(Number(item.discountAmount || 0), 0), subtotal)
      : subtotal * Math.min(Math.max(Number(item.discountPercent || 0), 0), 100) / 100;
  }

  function itemEffectiveDiscountPercent(item) {
    const subtotal = itemSubtotal(item);
    return subtotal > 0 ? Number(((itemDiscount(item) / subtotal) * 100).toFixed(2)) : 0;
  }

  function updateItemDiscountPercent(index, value) {
    if (!/^\d{0,3}(\.\d{0,2})?$/.test(value) || (value !== "" && Number(value) > 100)) return;
    const item = form.items[index];
    updateItem(index, { discountPercent: value, discountAmount: value === "" ? "" : Number((itemSubtotal(item) * Number(value) / 100).toFixed(2)), discountMode: "percent", rateInput: undefined });
  }

  function updateItemRate(index, value) {
    if (!/^\d*(\.\d{0,2})?$/.test(value)) return;
    const item = form.items[index];
    const mrp = itemUnitPrice(item);
    if (value !== "" && Number(value) > mrp) return;
    const rate = value === "" ? mrp : Number(value);
    const discountPercent = mrp > 0 ? Number((((mrp - rate) / mrp) * 100).toFixed(2)) : 0;
    const discountAmount = Number(((mrp - rate) * Number(item.quantity || 0)).toFixed(2));
    updateItem(index, { discountPercent, discountAmount, discountMode: "percent", rateInput: value });
  }

  const quotationSubtotal = form.items.reduce((total, item) => total + itemSubtotal(item), 0);
  const productDiscount = form.items.reduce((total, item) => total + itemDiscount(item), 0);
  const productsAmount = Math.max(quotationSubtotal - productDiscount, 0);
  const generalDiscount = form.generalDiscountMode === "amount"
    ? Math.min(Math.max(Number(form.generalDiscountAmount || 0), 0), productsAmount)
    : productsAmount * Math.min(Math.max(Number(form.generalDiscountPercent || 0), 0), 100) / 100;
  const effectiveGeneralDiscountPercent = productsAmount > 0 ? Number(((generalDiscount / productsAmount) * 100).toFixed(2)) : 0;
  const freightPacking = Math.max(Number(form.freightPacking || 0), 0);
  const quotationTotal = Math.max(productsAmount - generalDiscount, 0) + freightPacking;
  const generalDiscountFactor = productsAmount > 0 ? Math.max(productsAmount - generalDiscount, 0) / productsAmount : 1;
  const productGst = form.items.reduce((total, item) => {
    const product = products.find((entry) => String(entry._id) === String(item.productId));
    const lineAmount = Math.max(itemSubtotal(item) - itemDiscount(item), 0);
    return total + lineAmount * generalDiscountFactor * Number(product?.taxRate ?? item.taxRate ?? 0) / 100;
  }, 0);
  const gstTax = Number((productGst + freightPacking * 0.18).toFixed(2));
  const grandTotal = Number((quotationTotal + gstTax).toFixed(2));

  function updateFinalDiscountAmount(value) {
    if (!/^\d*(\.\d{0,2})?$/.test(value)) return;
    if (value === "") return setForm((current) => ({ ...current, generalDiscountPercent: "", generalDiscountAmount: "", generalDiscountMode: "amount" }));
    const amount = Number(value);
    if (amount > productsAmount) return;
    const discountPercent = productsAmount > 0 ? Number(((amount / productsAmount) * 100).toFixed(2)) : 0;
    setForm((current) => ({ ...current, generalDiscountPercent: discountPercent, generalDiscountAmount: value, generalDiscountMode: "amount" }));
  }

  function updateFinalDiscountPercent(value) {
    if (!/^\d{0,3}(\.\d{0,2})?$/.test(value) || (value !== "" && Number(value) > 100)) return;
    const discountAmount = value === "" ? "" : Number((productsAmount * Number(value) / 100).toFixed(2));
    setForm((current) => ({ ...current, generalDiscountPercent: value, generalDiscountAmount: discountAmount, generalDiscountMode: "percent" }));
  }

  return (
    <div className="crm-content-inner quotation-management-page">
      <div className="section-heading">
        <div><h1>Quotations</h1><p>{canViewAll ? "View all team quotations, including every revision." : "View quotations added by you and their revision history."}</p></div>
        {canCreate && <button className="primary-action" type="button" onClick={() => openCreate()}><Plus size={17} />Add quotation</button>}
      </div>
      <div className="quotation-toolbar">
        <div className="quotation-filter-tabs">
          {["All", ...quotationStatuses, "Revised"].map((item) => <button className={filter === item ? "active" : ""} type="button" key={item} onClick={() => { if (filter === item) return; setSearching(true); setFilter(item); setPage(1); setQuotations([]); setPagination({ total: 0, totalPages: 1 }); }}>{item}</button>)}
        </div>
        <label className="user-search quotation-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search quotations" /></label>
        <label className="lead-date-filter"><span>Date</span><Select className="antd-crm-select quotation-date-select" value={dateRange} showSearch optionFilterProp="label" onChange={(value) => { setDateRange(value); setPage(1); }} options={[{ value: "month", label: "Current month" }, { value: "lastMonth", label: "Last month" }, { value: "lastYear", label: "Last year" }, { value: "today", label: "Today" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "all", label: "All time" }]} /></label>
      </div>
      <div className="quotation-table-wrap" ref={tableWrapRef}>
        <span className="loading-sr-only" role="status">{showTableSkeleton ? "Loading quotations" : ""}</span>
        <table className="quotation-table">
          <thead><tr><th scope="col">S.No.</th><th>Quotation</th><th className="quotation-company-column">Company</th><th>Quotation date</th>{showMargin && <><th>Minimum price</th><th>Margin %</th></>}<th>Amount</th><th className="quotation-status-column">Status</th><th>Contact</th><th>Created by</th><th>Convert To</th><th className="actions-heading">Actions</th></tr></thead>
          <tbody>
            {showTableSkeleton ? <TableSkeletonRows columns={showMargin ? 12 : 10} /> : quotationGroups.length ? quotationGroups.map((group, index) => { const quotation = group.latest; const conversionStage = quotation.conversionStage || 'quotation'; const conversionOptions = [
              ...(canCreateSalesOrder || quotation.salesOrderId ? [{ value: 'salesOrder', label: quotation.salesOrderId ? 'Sales Order (created)' : 'Sales Order' }] : []),
              ...(canCreateProformaInvoice || quotation.proformaInvoiceId ? [{ value: 'proforma', label: quotation.proformaInvoiceId ? 'Proforma Invoice (created)' : 'Proforma Invoice' }] : []),
              ...(canCreateInvoice || quotation.invoiceId ? [{ value: 'invoice', label: quotation.invoiceId ? 'Invoice (created)' : 'Invoice' }] : []),
            ]; const currentConversion = conversionStage === 'quotation' ? undefined : conversionStage; const conversionDisabled = quotation.status !== 'Accepted' || Boolean(pendingConversions[quotation._id]) || !conversionOptions.length; return (
              <tr className="quotation-row" key={group.rootId} data-record-id={group.rootId} onClick={() => setDialog({ mode: "history", group })}>
                <td>{index + 1}</td><td><div className="quotation-table-meta"><span className="quotation-table-number">{quotationNumber(quotation)}</span>{Number(quotation.revisionNumber) > 0 ? <span className="quotation-revision-badge">Revised</span> : <span className="quotation-original-badge">Original</span>}</div></td>
                <td className="quotation-company-column"><strong>{quotation.company || "No company"}</strong><small>{quotation.contactName || "No person selected"}</small>{quotation.items?.length ? <Tooltip placement="topLeft" overlayClassName="quotation-list-tooltip" title={<QuotationListTooltip heading="Products" rows={quotation.items.map((item) => `${quotationItemValue(item, productById)} × ${item.quantity}`)} />}><div className="quotation-table-products"><small>{quotationProductsText(quotation, productById)}</small></div></Tooltip> : <small>No products</small>}</td>
                <td>{formatDisplayDate(quotation.quotationDate || quotation.createdAt)}</td>
                {showMargin && <><td className="quotation-amount-cell"><strong>Rs. {quotationConvertedAmount(quotation, productById).toLocaleString("en-IN", { maximumFractionDigits: 0 })}</strong></td><td className="quotation-margin-cell">{quotation.items?.length ? <Tooltip placement="top" overlayClassName="quotation-list-tooltip" title={<QuotationListTooltip heading="Product margins" rows={quotation.items.map((item) => `${quotationItemValue(item, productById)}: ${Number(productById.get(String(item.productId))?.marginPercent || 0).toLocaleString("en-IN")}%`)} />}><small>{quotationMarginsText(quotation, productById)}</small></Tooltip> : <span>—</span>}</td></>}<td className="quotation-amount-cell"><strong>Rs. {Number(quotation.amount || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}</strong>{Number(quotation.generalDiscountPercent) > 0 && <small>{formatPercent(quotation.generalDiscountPercent)}% general discount</small>}</td>
                <td className="quotation-status-column"><div className="quotation-table-status" onClick={(event) => event.stopPropagation()}><LeadDropdown value={pendingStatuses[quotation._id] || quotation.status} options={quotationStatuses} onChange={(status) => updateStatus(quotation, status)} disabled={!canEdit || Boolean(pendingStatuses[quotation._id])} loading={Boolean(pendingStatuses[quotation._id])} ariaLabel={`Status for ${quotation.company || "quotation"}`} /></div></td>
                <td><div className="quotation-contact"><span className={!quotation.email ? "is-empty" : ""}><Mail size={14} />{quotation.email || "No email"}</span><span className={!quotation.phone ? "is-empty" : ""}><Phone size={14} /><PhoneLink phone={quotation.phone} /></span></div></td><td>{quotation.createdByName || "You"}</td>
                <td onClick={(event) => event.stopPropagation()}><Select className="quotation-convert-select" value={currentConversion} placeholder={quotation.status === 'Accepted' ? 'Convert to…' : 'Accept first'} options={conversionOptions} disabled={conversionDisabled} loading={Boolean(pendingConversions[quotation._id])} aria-label={`Convert ${quotation.company || 'quotation'} to next document`} onChange={(target) => convertQuotationDocument(quotation, target)} /></td>
                <td><div className="table-actions" onClick={(event) => event.stopPropagation()}>{(canEdit || quotation.notes) && <button className="icon-action quotation-notes" type="button" title={quotation.notes ? "View or edit internal notes" : "Add internal notes"} aria-label={`Manage internal notes for ${quotation.company || "quotation"}`} onClick={() => setDialog({ mode: "notes", quotation, notes: quotation.notes || "" })}><StickyNote size={16} /></button>}<button className="icon-action download" type="button" title="Download quotation PDF" aria-label={`Download quotation for ${quotation.company || "company"}`} disabled={Boolean(pendingDownloads[quotation._id])} onClick={() => downloadPdf(quotation)}><Download size={16} /></button>{canDelete && <button className="icon-action delete" type="button" title="Delete latest quotation" onClick={() => setDialog({ mode: "delete", quotation })}><Trash2 size={16} /></button>}<Dropdown placement="bottomRight" trigger={["click"]} overlayClassName="quotation-action-dropdown" menu={{ items: quotationActionItems(quotation), onClick: ({ key, domEvent }) => { domEvent.stopPropagation(); handleQuotationAction(key, quotation); } }}><button className="icon-action quotation-menu" type="button" title="Preview or manage quotation" aria-label={`Open actions for ${quotation.company || "quotation"}`} aria-haspopup="menu"><MoreHorizontal size={18} /></button></Dropdown></div></td>
              </tr>
            ); }) : <tr><td className="empty-table" colSpan={showMargin ? 12 : 10}>No quotations found for this filter.</td></tr>}
          </tbody>
        </table>
        <div ref={loadMoreRef} className="infinite-scroll-status" aria-live="polite">{showTableSkeleton ? <span>Loading quotations…</span> : searching && page > 1 ? <><LoaderCircle size={15} />Loading more quotations…</> : <span>{quotationGroups.length} of {pagination.total || 0} quotations</span>}</div>
      </div>
      {dialog?.mode === "history" && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDialog(null)}>
          <div className="user-modal quotation-history-modal">
            <div className="modal-heading"><div><span className="dashboard-kicker">Revision history</span><h2>{dialog.group.latest.company || "Unnamed company"}</h2><p>{dialog.group.revisions.length} saved version{dialog.group.revisions.length === 1 ? "" : "s"}</p></div><button className="modal-close" type="button" aria-label="Close revision history" onClick={() => setDialog(null)}><X size={18} /></button></div>
            <div className="quotation-history-list">
              {dialog.group.revisions.map((quotation, index, revisions) => ({ quotation, previous: revisions[index - 1] })).reverse().map(({ quotation, previous }, index) => (
                <article className={index === 0 ? "latest" : ""} key={quotation._id}>
                  <div className="quotation-history-heading"><div><strong>{Number(quotation.revisionNumber) > 0 ? `Revision ${quotation.revisionNumber}` : "Original quotation"}</strong>{index === 0 && <span>Latest</span>}</div><div><button className="icon-action download" type="button" title="Download this version as PDF" aria-label={`Download ${Number(quotation.revisionNumber) > 0 ? `revision ${quotation.revisionNumber}` : "original quotation"}`} disabled={Boolean(pendingDownloads[quotation._id])} onClick={() => downloadPdf(quotation)}><Download size={15} /></button><time>{formatDisplayDate(quotation.quotationDate || quotation.createdAt)}</time></div></div>
                  <div className="quotation-history-summary"><span>Total <strong>{formatCurrency(quotation.amount)}</strong></span><span>General discount <strong>{formatPercent(quotation.generalDiscountPercent)}%</strong></span><span>Status <strong>{quotation.status}</strong></span></div>
                  {quotation.notes && <div className="quotation-history-notes"><strong>Quotation notes</strong><p>{quotation.notes}</p></div>}
                  <div className="quotation-history-products">{quotation.items?.map((item, itemIndex) => { const product = productById.get(String(item.productId)); return <span key={`${quotation._id}-${item.productId || "custom"}-${itemIndex}`}>{quotationItemDescription(item)} × {item.quantity} at {formatCurrency(quotationItemRate(item))}{showMargin && <> · Margin {product ? `${Number(product.marginPercent || 0).toLocaleString("en-IN")}%` : "—"}</>}</span>; })}</div>
                  <div className="quotation-change-list"><strong>Changes in this version</strong>{revisionChanges(quotation, previous).map((change) => <span key={change}>{change}</span>)}</div>
                </article>
              ))}
            </div>
            <div className="modal-footer"><button className="secondary-action" type="button" onClick={() => setDialog(null)}>Close</button>{canCreate && <button className="primary-action" type="button" disabled={!dialog.group.latest.leadId} onClick={() => openRevision(dialog.group.latest)}><CopyPlus size={16} />Create next revision</button>}</div>
          </div>
        </div>
      )}
      {dialog?.mode === "delete" && <div className="modal-backdrop" role="presentation"><div className="confirm-modal"><div className="confirm-icon"><Trash2 size={20} /></div><h2>Delete this quotation?</h2><p>This will permanently remove the quotation for <strong>{dialog.quotation.company || "this company"}</strong>.</p><div className="modal-footer"><button className="secondary-action" type="button" onClick={() => setDialog(null)}>Cancel</button><button className="danger-action" type="button" onClick={deleteQuotation}>Delete quotation</button></div></div></div>}
      {dialog?.mode === "notes" && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !saving && setDialog(null)}><div className="user-modal quotation-notes-modal"><div className="modal-heading"><div><span className="dashboard-kicker"><StickyNote size={14} /> Quotation notes</span><h2>{dialog.quotation.company || "Quotation"}</h2></div><button className="modal-close" disabled={saving} type="button" aria-label="Close notes" onClick={() => setDialog(null)}><X size={18} /></button></div><textarea maxLength={3000} readOnly={!canEdit} value={dialog.notes} onChange={(event) => setDialog({ ...dialog, notes: event.target.value })} placeholder="Add notes to print in the quotation PDF." /><div className="modal-footer"><button className="secondary-action" type="button" disabled={saving} onClick={() => setDialog(null)}>Close</button>{canEdit && <LoadingButton loading={saving} loadingText="Saving notes…" onClick={saveQuotationNotes}>Save notes</LoadingButton>}</div></div></div>}
      {dialog && ["create", "copy", "edit", "revise"].includes(dialog.mode) && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !saving && setDialog(null)}>
          <form className="user-modal quotation-modal" onSubmit={submitQuotation}>
            <div className="modal-heading"><div><span className="dashboard-kicker">Quotation workspace</span><h2>{dialog.mode === "create" ? "Add a new quotation" : dialog.mode === "copy" ? "Duplicate quotation" : dialog.mode === "revise" ? `Create revision ${(dialog.quotation.revisionNumber || 0) + 1}` : "Edit quotation"}</h2></div><button className="modal-close" disabled={saving} type="button" aria-label="Close" onClick={() => setDialog(null)}><X size={18} /></button></div>
            <div className="modal-fields">
              <label className="full-field">Company lead<Select className="antd-crm-select quotation-lead-select" showSearch optionFilterProp="label" value={form.leadId || undefined} placeholder="Select a company" disabled={!['create', 'copy'].includes(dialog.mode) && Boolean(form.leadId)} options={leads.map((lead) => ({ value: lead._id, label: (lead.company && lead.company !== "N/A" ? lead.company : "Unnamed company").toLocaleUpperCase("en-IN") }))} popupRender={(menu) => <><div className="quotation-company-menu">{menu}</div><button className="dropdown-management-action quotation-add-company" type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => navigate("/leads?create=1")}><Plus size={14} /> Add company</button></>} onChange={(leadId) => setForm((current) => applyLead(leadId, current))} /></label>
              <label className="full-field">Person<Select className="antd-crm-select quotation-lead-select" allowClear showSearch optionFilterProp="label" value={form.contactPersonKey || undefined} placeholder={!form.leadId ? "Select a company first" : selectedLeadPeople.length ? "Select a person" : "No people added to this company"} disabled={!form.leadId || !selectedLeadPeople.length} options={selectedLeadPeople.map((person, index) => ({ value: person._id || `legacy-${index}`, label: `${person.name || `Person ${index + 1}`}${person.role ? ` - ${person.role}` : ""}${person.number ? ` - ${person.number}` : ""}` }))} onChange={applyPerson} onClear={() => applyPerson("")} /></label>
              {selectedLead && <div className="full-field quotation-lead-summary"><strong>Company details</strong><div><span><small>Company</small>{selectedLead.company && selectedLead.company !== "N/A" ? selectedLead.company : "Not provided"}</span><span><small>Company type</small>{selectedLead.customerType || "Not provided"}</span><span><small>Address</small>{[selectedLead.address1, selectedLead.address2, selectedLead.area, selectedLead.city, selectedLead.state].filter(Boolean).join(", ") || "Not provided"}</span><span><small>People</small>{selectedLeadPeople.length}</span></div></div>}
              <label>Quotation date<AntDatePicker value={form.quotationDate} onChange={(quotationDate) => setForm({ ...form, quotationDate })} required /></label>
              <label>Person name<input className="quotation-name-input" value={form.contactName} onChange={(event) => setForm({ ...form, contactName: event.target.value })} placeholder="Taken from selected person" /></label>
              <label>Role<input value={form.contactRole} onChange={(event) => setForm({ ...form, contactRole: event.target.value })} placeholder="Taken from selected person" /></label>
              <label>Company name<input className="quotation-name-input" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} placeholder="Optional" /></label>
              <label>Email address<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="person@company.com" /></label>
              <label>Phone number<div className="quotation-phone-input"><span>+91</span><input inputMode="numeric" type="tel" maxLength="10" pattern="[0-9]{10}" title="Enter exactly 10 digits" value={form.phone} onChange={(event) => setForm({ ...form, phone: indianMobileDigits(event.target.value) })} placeholder="10-digit mobile number" /></div></label>
              <div className="full-field quotation-items">
                <div className="quotation-items-heading"><strong>Products</strong><small>Select from Product Master or type a quotation-only product name.</small></div>
                <div className="quotation-items-scroll" role="region" aria-label="Quotation product fields" tabIndex={0}>
                  <div className="quotation-items-grid">
                <div className="quotation-item-labels" aria-hidden="true"><span>Product</span><span>Description</span><span>MRP</span><span>Qty / Unit</span><span>GST %</span><span>Discount %</span><span>Rate</span><span>Amount</span><span /></div>
                {form.items.map((item, index) => {
                  const subtotal = itemSubtotal(item);
                  const discount = itemDiscount(item);
                  const amount = Math.max(subtotal - discount, 0);
                  const product = products.find((entry) => String(entry._id) === String(item.productId));
                  const mrp = itemUnitPrice(item);
                  const effectiveRate = Number(item.quantity || 0) > 0 ? amount / Number(item.quantity) : mrp;
                  const rateValue = item.rateInput ?? effectiveRate.toFixed(2);
                  return <div className="quotation-item-row" key={`${index}-${item.productId}`}>
                    <label className="quotation-item-field"><span className="quotation-item-field-label">Product</span><AutoComplete className="antd-crm-select quotation-product-select" value={item.productName || ""} placeholder="Select or type product" options={productOptions} filterOption={(input, option) => option.searchText.toLowerCase().includes(input.toLowerCase())} optionRender={(option) => <div className="quotation-product-option" title={option.data.description}><strong>{option.data.label}</strong><small>MRP: Rs. {option.data.price.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</small></div>} onChange={(productName) => changeProduct(index, productName)} /></label>
                    <label className="quotation-item-field"><span className="quotation-item-field-label">Description</span><textarea maxLength={1000} rows={2} value={item.description || ""} onChange={(event) => updateItem(index, { description: event.target.value })} placeholder="Product description (editable)" /></label>
                    <label className="quotation-item-field"><span className="quotation-item-field-label">MRP</span>{item.productId ? <span className="quotation-rate-display">{formatCurrency(mrp)}</span> : <input className="quotation-custom-rate" aria-label={`MRP for custom product ${index + 1}`} required min="0" step="0.01" type="number" value={item.unitPrice} onChange={(event) => updateItem(index, { unitPrice: event.target.value, rateInput: undefined })} placeholder="MRP" />}</label>
                    <label className="quotation-item-field"><span className="quotation-item-field-label">Qty / Unit</span><div className="quotation-quantity-field"><input required min="0.01" step="0.01" type="number" value={item.quantity} onChange={(event) => updateItem(index, { quantity: event.target.value })} placeholder="Qty" aria-label={`Quantity for product ${index + 1}`} /><span>{quotationItemUnit(item, product)}</span></div></label>
                    <label className="quotation-item-field"><span className="quotation-item-field-label">GST %</span><input required min="0" max="100" step="any" type="number" value={item.productId ? product?.taxRate ?? 0 : item.taxRate} disabled={Boolean(item.productId)} onChange={(event) => updateItem(index, { taxRate: event.target.value })} placeholder="GST" /></label>
                    <label className="quotation-item-field"><span className="quotation-item-field-label">Discount %</span><input aria-label={`Discount percentage for item ${index + 1}`} inputMode="decimal" type="text" value={item.discountMode === "amount" ? itemEffectiveDiscountPercent(item) : item.discountPercent} onFocus={(event) => event.target.select()} onChange={(event) => updateItemDiscountPercent(index, event.target.value)} placeholder="0%" /></label>
                    <label className="quotation-item-field"><span className="quotation-item-field-label">Rate</span><input aria-label={`Rate after discount for item ${index + 1}`} inputMode="decimal" type="text" value={rateValue} onFocus={(event) => event.target.select()} onBlur={() => updateItem(index, { rateInput: undefined })} onChange={(event) => updateItemRate(index, event.target.value)} placeholder="Rate" /></label>
                    <div className="quotation-item-field quotation-item-amount"><span className="quotation-item-field-label">Amount</span><span className="quotation-line-total">{formatCurrency(amount)}</span></div>
                    {form.items.length > 1 ? <button className="icon-action delete" type="button" title="Remove product" onClick={() => setForm({ ...form, items: form.items.filter((_, itemIndex) => itemIndex !== index) })}><Trash2 size={15} /></button> : <span />}
                  </div>;
                })}
                  </div>
                </div>
                <div className="quotation-product-footer"><button className="secondary-action quotation-add-product" type="button" onClick={() => setForm({ ...form, items: [...form.items, { ...emptyItem }] })}><Plus size={14} />Add product</button><div className="quotation-price-suggestion-area">{Object.entries(priceSuggestions).flatMap(([itemIndex, suggestions]) => suggestions.map((suggestion) => <button key={`${itemIndex}-${suggestion.source}-${suggestion.unitPrice}`} type="button" onClick={() => applySuggestedPrice(Number(itemIndex), suggestion.unitPrice)}>Use Rs. {suggestion.unitPrice.toLocaleString("en-IN")} <small>{suggestion.source === "salesOrder" ? "Sales order" : "Quotation"}</small></button>))}</div></div>
                <div className="quotation-totals"><span>Products total <strong>Rs. {productsAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>Freight / Packing <strong>+ Rs. {freightPacking.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>General discount ({formatPercent(effectiveGeneralDiscountPercent)}%) <strong>- Rs. {generalDiscount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>Taxable total <strong>Rs. {quotationTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span>GST tax <strong>+ Rs. {gstTax.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span><span className="quotation-total">Grand total <strong>Rs. {grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span></div>
              </div>
              <div className="full-field quotation-final-discount"><label>General discount %<input aria-label="General discount percentage" inputMode="decimal" type="text" value={form.generalDiscountMode === "amount" ? effectiveGeneralDiscountPercent : form.generalDiscountPercent} onFocus={(event) => event.target.select()} onChange={(event) => updateFinalDiscountPercent(event.target.value)} placeholder="0%" /></label><label>General discount amount<input aria-label="General discount amount" inputMode="decimal" type="text" value={form.generalDiscountMode === "percent" ? generalDiscount.toFixed(2) : form.generalDiscountAmount} onFocus={(event) => event.target.select()} onChange={(event) => updateFinalDiscountAmount(event.target.value)} placeholder="Rs. 0.00" /></label></div>
              <label>Freight / Packing amount<input min="0" step="0.01" type="number" value={form.freightPacking} onChange={(event) => setForm({ ...form, freightPacking: event.target.value })} placeholder="0.00" /></label>
              <label>Status<LeadDropdown value={form.status} options={quotationStatuses} onChange={(status) => setForm({ ...form, status })} /></label>
              <label className="full-field">Quotation notes<textarea maxLength={3000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="These notes appear in a box above Terms & Conditions in the PDF." /></label>
            </div>
            <div className="modal-footer quotation-form-footer"><div className="quotation-form-actions"><button className="secondary-action quotation-preview-button" type="button" disabled={saving} onClick={previewForm}><Eye size={16} />Preview</button><LoadingButton loading={saving && !sendingEmail} loadingText="Saving…" disabled={saving || !form.leadId}>Save</LoadingButton><Dropdown placement="topRight" trigger={["click"]} overlayClassName="quotation-action-dropdown" menu={{ items: [{ key: "email", icon: <Mail size={15} />, label: "Email" }, { key: "whatsapp", icon: <MessageCircle size={15} />, label: "WhatsApp", disabled: true }], onClick: ({ key }) => { if (key === "email") emailSubmitRef.current?.click(); } }}><button className="primary-action quotation-send-button" type="button" disabled={saving || !form.leadId}><Send size={16} />{sendingEmail ? "Sending…" : "Send"}</button></Dropdown><button ref={emailSubmitRef} type="submit" data-send-email="true" hidden aria-hidden="true" tabIndex={-1} /></div></div>
          </form>
        </div>
      )}
      {preview && <div className="modal-backdrop quotation-preview-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closePreview()}><div className="user-modal quotation-preview-modal" role="dialog" aria-modal="true" aria-label={`Quotation preview for ${preview.title}`}><button className="modal-close" type="button" aria-label="Close preview" onClick={closePreview}><X size={18} /></button><div className="quotation-preview-content">{preview.loading ? <div className="quotation-preview-state"><LoaderCircle className="quotation-search-spinner" size={22} />Preparing preview…</div> : preview.error ? <div className="quotation-preview-state" role="alert">{preview.error}</div> : <iframe title="Quotation PDF preview" src={`${preview.url}#toolbar=0&navpanes=0`} />}</div></div></div>}
    </div>
  );
}

export default QuotationsPanel;
