import { trackDataRequest } from './requestLoading.js';

const configuredApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
export const API_URL = `${configuredApiUrl.replace(/\/+$/, '')}/`;

async function request(path, options = {}) {
  const { background = false, ...fetchOptions } = options;
  const apiPath = path.replace(/^\/+/, '');
  const finishLoading = !background && (fetchOptions.method || 'GET') === 'GET' && !apiPath.startsWith('api/auth/') && !apiPath.startsWith('api/search')
    ? trackDataRequest(apiPath, fetchOptions.headers?.Authorization)
    : null;
  try {
    const isMultipart = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
    const requestUrl = new URL(apiPath, API_URL).toString();
    const response = await fetch(requestUrl, { cache: 'no-store', ...fetchOptions, headers: { ...(isMultipart ? {} : { 'Content-Type': 'application/json' }), ...(fetchOptions.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Request failed.');
    return data;
  } finally {
    finishLoading?.();
  }
}

export const api = {
  globalSearch: (token, query) => request(`/api/search?q=${encodeURIComponent(query)}`, { headers: { Authorization: `Bearer ${token}` } }),
  pricingSettings: (token) => request('/api/pricing-settings', { headers: { Authorization: `Bearer ${token}` } }),
  savePricingSettings: (token, body) => request('/api/pricing-settings', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  bankSettings: (token) => request('/api/bank-settings', { headers: { Authorization: `Bearer ${token}` } }),
  saveBankSettings: (token, body) => request('/api/bank-settings', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  smtpSettings: (token) => request('/api/smtp-settings', { headers: { Authorization: `Bearer ${token}` } }),
  saveSmtpSettings: (token, body) => request('/api/smtp-settings', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  clearSmtpSettings: (token) => request('/api/smtp-settings', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  testSmtpSettings: (token, email) => request('/api/smtp-settings/test', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ email }) }),
  whatsappSettings: (token) => request('/api/whatsapp/settings', { headers: { Authorization: `Bearer ${token}` } }),
  followUpManagement: (token) => request('/api/followups', { headers: { Authorization: `Bearer ${token}` } }),
  saveFollowUpManagement: (token, body) => request('/api/followups', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  runFollowUpBatch: (token) => request('/api/followups/run', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }),
  saveWhatsAppSettings: (token, body) => request('/api/whatsapp/settings', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  whatsappStatus: (token) => request('/api/whatsapp/status', { headers: { Authorization: `Bearer ${token}` } }),
  whatsappActivity: (token) => request('/api/whatsapp/activity', { headers: { Authorization: `Bearer ${token}` } }),
  connectWhatsApp: (token) => request('/api/whatsapp/connect', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }),
  disconnectWhatsApp: (token) => request('/api/whatsapp/disconnect', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }),
  previewWhatsAppRule: (token, body) => request('/api/whatsapp/preview', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  retryWhatsAppActivity: (token, id) => request(`/api/whatsapp/activity/${id}/retry`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }),
  login: (body) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  session: (token) => request('/api/auth/session', { headers: { Authorization: `Bearer ${token}` }, background: true }),
  requestRegistrationOtp: (body) => request('/api/auth/register/request', { method: 'POST', body: JSON.stringify(body) }),
  verifyRegistrationOtp: (body) => request('/api/auth/register/verify', { method: 'POST', body: JSON.stringify(body) }),
  requestResetOtp: (body) => request('/api/auth/forgot-password/request', { method: 'POST', body: JSON.stringify(body) }),
  verifyResetOtp: (body) => request('/api/auth/forgot-password/verify-otp', { method: 'POST', body: JSON.stringify(body) }),
  resetPassword: (body) => request('/api/auth/forgot-password/reset', { method: 'POST', body: JSON.stringify(body) }),
  profile: (token) => request('/api/profile', { headers: { Authorization: `Bearer ${token}` } }),
  updateProfile: (token, body) => request('/api/profile', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  changePassword: (token, body) => request('/api/profile/password', { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  dashboard: (token) => request('/api/dashboard/summary', { headers: { Authorization: `Bearer ${token}` } }),
  dashboardTargets: (token) => request('/api/dashboard/targets', { headers: { Authorization: `Bearer ${token}` } }),
  reportCatalog: (token) => request('/api/reports/catalog', { headers: { Authorization: `Bearer ${token}` } }),
  reportOptions: (token, module) => request(`/api/reports/options?module=${encodeURIComponent(module)}`, { headers: { Authorization: `Bearer ${token}` } }),
  previewReport: (token, body) => request('/api/reports/preview', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  roles: (token) => request('/api/roles', { headers: { Authorization: `Bearer ${token}` } }),
  roleOptions: (token) => request('/api/roles/options', { headers: { Authorization: `Bearer ${token}` } }),
  createRole: (token, body) => request('/api/roles', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateRole: (token, id, body) => request(`/api/roles/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteRole: (token, id) => request(`/api/roles/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  users: (token, params = {}) => { const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '')).toString(); return request(`/api/users${query ? `?${query}` : ''}`, { headers: { Authorization: `Bearer ${token}` } }); },
  leads: (token, params = {}) => {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== ''),
    ).toString();
    return request(`/api/leads${query ? `?${query}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
  },
  createLead: (token, body) => request('/api/leads', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateLead: (token, id, body) => request(`/api/leads/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteLead: (token, id) => request(`/api/leads/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  createCustomer: (token, leadId, body) => request(`/api/leads/${leadId}/customers`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateCustomer: (token, leadId, customerId, body) => request(`/api/leads/${leadId}/customers/${customerId}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteCustomer: (token, leadId, customerId) => request(`/api/leads/${leadId}/customers/${customerId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  leadOptions: (token) => request('/api/lead-options', { headers: { Authorization: `Bearer ${token}` } }),
  createLeadOption: (token, body) => request('/api/lead-options', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateLeadOption: (token, id, body) => request(`/api/lead-options/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteLeadOption: (token, id) => request(`/api/lead-options/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  createFollowUp: (token, id, body) => request(`/api/leads/${id}/followups`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateFollowUp: (token, id, followUpId, body) => request(`/api/leads/${id}/followups/${followUpId}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteFollowUp: (token, id, followUpId) => request(`/api/leads/${id}/followups/${followUpId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  sendFollowUpWhatsApp: (token, id, followUpId, message) => request(`/api/leads/${id}/followups/${followUpId}/send-whatsapp`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ message }) }),
  createUser: (token, body) => request('/api/users', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateUser: (token, id, body) => request(`/api/users/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteUser: (token, id) => request(`/api/users/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  products: (token, params = {}) => { const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '')).toString(); return request(`/api/products${query ? `?${query}` : ''}`, { headers: { Authorization: `Bearer ${token}` } }); },
  productFilterOptions: (token) => request('/api/products/filter-options', { headers: { Authorization: `Bearer ${token}` } }),
  categories: (token) => request('/api/categories', { headers: { Authorization: `Bearer ${token}` } }),
  syncCategoriesFromProducts: (token, categories = []) => request('/api/categories/sync-from-products', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ categories }) }),
  createCategory: (token, body) => request('/api/categories', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateCategory: (token, id, body) => request(`/api/categories/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteCategory: (token, id) => request(`/api/categories/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  createSubCategory: (token, categoryId, body) => request(`/api/categories/${categoryId}/subcategories`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateSubCategory: (token, categoryId, subCategoryId, body) => request(`/api/categories/${categoryId}/subcategories/${subCategoryId}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteSubCategory: (token, categoryId, subCategoryId) => request(`/api/categories/${categoryId}/subcategories/${subCategoryId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  createSubSubCategory: (token, categoryId, subCategoryId, body) => request(`/api/categories/${categoryId}/subcategories/${subCategoryId}/subsubcategories`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateSubSubCategory: (token, categoryId, subCategoryId, subSubCategoryId, body) => request(`/api/categories/${categoryId}/subcategories/${subCategoryId}/subsubcategories/${subSubCategoryId}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  deleteSubSubCategory: (token, categoryId, subCategoryId, subSubCategoryId) => request(`/api/categories/${categoryId}/subcategories/${subCategoryId}/subsubcategories/${subSubCategoryId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  quotations: (token, params = {}, options = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '')).toString();
    return request(`/api/quotations${query ? `?${query}` : ''}`, { ...options, headers: { Authorization: `Bearer ${token}` } });
  },
  quotationPriceSuggestion: (token, leadId, productId, productCode) => request(`/api/quotations/pricing-history?${new URLSearchParams({ leadId, productId, productCode })}`, { headers: { Authorization: `Bearer ${token}` } }),
  createQuotation: (token, body) => request('/api/quotations', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  updateQuotation: (token, id, body) => request(`/api/quotations/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  sendQuotationEmail: (token, id, pdf) => { const body = new FormData(); body.append('pdf', pdf, 'quotation.pdf'); return request(`/api/quotations/${id}/send-email`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body }); },
  updateQuotationNotes: (token, id, notes) => request(`/api/quotations/${id}/notes`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ notes }) }),
  updateQuotationStatus: (token, id, status) => request(`/api/quotations/${id}/status`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ status }) }),
  deleteQuotation: (token, id) => request(`/api/quotations/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  salesOrders: (token, params = {}) => { const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '')).toString(); return request(`/api/sales-orders${query ? `?${query}` : ''}`, { headers: { Authorization: `Bearer ${token}` } }); },
  createSalesOrder: (token, body) => request('/api/sales-orders', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  convertSalesOrderToProforma: (token, id) => request(`/api/sales-orders/${id}/convert-to-proforma`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({}) }),
  updateSalesOrder: (token, id, body) => request(`/api/sales-orders/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  sendSalesOrderEmail: (token, id, pdf) => { const body = new FormData(); body.append('pdf', pdf, 'sales-order.pdf'); return request(`/api/sales-orders/${id}/send-email`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body }); },
  updateSalesOrderStatus: (token, id, status) => request(`/api/sales-orders/${id}/status`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ status }) }),
  deleteSalesOrder: (token, id) => request(`/api/sales-orders/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  billingDocuments: (token, kind, params = {}) => { const path = kind === 'invoices' ? 'invoices' : 'proforma-invoices'; const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '')).toString(); return request(`/api/${path}${query ? `?${query}` : ''}`, { headers: { Authorization: `Bearer ${token}` } }); },
  createBillingDocument: (token, kind, body) => request(`/api/${kind === 'invoices' ? 'invoices' : 'proforma-invoices'}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  convertProformaToInvoice: (token, id) => request(`/api/proforma-invoices/${id}/convert-to-invoice`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({}) }),
  updateBillingDocument: (token, kind, id, body) => request(`/api/${kind === 'invoices' ? 'invoices' : 'proforma-invoices'}/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  sendBillingDocumentEmail: (token, kind, id, pdf) => { const body = new FormData(); body.append('pdf', pdf, `${kind === 'invoices' ? 'invoice' : 'proforma-invoice'}.pdf`); return request(`/api/${kind === 'invoices' ? 'invoices' : 'proforma-invoices'}/${id}/send-email`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body }); },
  updateBillingDocumentStatus: (token, kind, id, status) => request(`/api/${kind === 'invoices' ? 'invoices' : 'proforma-invoices'}/${id}/status`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ status }) }),
  deleteBillingDocument: (token, kind, id) => request(`/api/${kind === 'invoices' ? 'invoices' : 'proforma-invoices'}/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
  createProduct: (token, body) => request('/api/products', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: body instanceof FormData ? body : JSON.stringify(body) }),
  updateProduct: (token, id, body) => request(`/api/products/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: body instanceof FormData ? body : JSON.stringify(body) }),
  deleteProduct: (token, id) => request(`/api/products/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }),
};

export function saveSession(data) { sessionStorage.setItem('jb_crm_token', data.token); sessionStorage.setItem('jb_crm_user', JSON.stringify(data.user)); }
export function getSession() { const token = sessionStorage.getItem('jb_crm_token'); const user = sessionStorage.getItem('jb_crm_user'); return token && user ? { token, user: JSON.parse(user) } : null; }
export function clearSession() { sessionStorage.removeItem('jb_crm_token'); sessionStorage.removeItem('jb_crm_user'); }
