import { Dropdown, Select } from 'antd';
import { ArrowDownAZ, ArrowDownUp, ArrowUpAZ, ChevronDown, Download, Edit3, FileDown, LoaderCircle, Package, Plus, Save, Search, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { API_URL, api, getSession } from '../services/api.js';
import { exportProductsCsv, importProductsCsv } from '../utils/productCsv.js';
import { can } from '../utils/permissions.js';
import useInfiniteScroll from '../hooks/useInfiniteScroll.js';
import LoadingButton from './LoadingButton.jsx';
import TableSkeletonRows from './TableSkeletonRows.jsx';

const emptyProduct = { partCode: '', description: '', hsnCode: '', brand: '', category: '', subCategory: '', subSubCategory: '', image: '', taxRate: 18, unit: 'Nos.', currency: 'USD', mrp: '', dollarAmount: '', marginPercent: '', isActive: true };
const taxOptions = [0, 5, 12, 18, 28].map((value) => ({ value, label: `${value}% GST` }));
const unitOptions = [{ value: 'Nos.', label: 'Nos.' }, { value: 'Mtr', label: 'Mtr' }];
const currencyOptions = [{ value: 'USD', label: 'USD - US Dollar' }, { value: 'INR', label: 'INR - Indian Rupee' }];
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const editableFields = ['partCode', 'description', 'brand', 'category', 'subCategory', 'subSubCategory', 'hsnCode', 'taxRate', 'unit', 'currency', 'dollarAmount', 'marginPercent', 'mrp'];
const productColumns = [
  { key: 'image', label: 'Image', sortValue: (product) => product.image ? 'Yes' : 'No' },
  { key: 'partCode', label: 'Part Code', filterable: true, value: (product) => product.partCode || product.code || '' },
  { key: 'description', label: 'Description', filterable: true, value: (product) => product.description || product.name || '' },
  { key: 'brand', label: 'Brand', filterable: true, value: (product) => product.brand || '' },
  { key: 'category', label: 'Category', filterable: true, value: (product) => product.category || '' },
  { key: 'subCategory', label: 'Sub category', filterable: true, value: (product) => product.subCategory || '' },
  { key: 'subSubCategory', label: 'Sub-sub category', filterable: true, value: (product) => product.subSubCategory || '' },
  { key: 'hsnCode', label: 'HSN Code', filterable: true, value: (product) => product.hsnCode || '' },
  { key: 'taxRate', label: 'GST', filterable: true, value: (product) => `${product.taxRate ?? 0}%`, sortValue: (product) => Number(product.taxRate ?? 0) },
  { key: 'unit', label: 'Unit', value: (product) => product.unit || 'Nos.' },
  { key: 'currency', label: 'Currency', filterable: true, value: (product) => product.currency || (Number(product.dollarAmount) > 0 ? 'USD' : 'INR') },
  { key: 'finalRate', label: 'Final rate', filterable: true, value: (product) => currency.format(Number(product.mrp ?? product.salePrice ?? 0)), sortValue: (product) => Number(product.mrp ?? product.salePrice ?? 0) },
];
function calculateFinalRate(productCurrency, priceAmount, marginPercent, pricingSettings) {
  if (priceAmount === '' || (productCurrency === 'USD' && marginPercent === '')) return null;
  const amount = Number(priceAmount);
  if (!Number.isFinite(amount) || amount < 0) return null;
  if (productCurrency === 'INR') return Number(amount.toFixed(2));
  const values = [amount, marginPercent, pricingSettings.dollarRate, pricingSettings.multiplier].map(Number);
  if (!values.every((value) => Number.isFinite(value) && value >= 0)) return null;
  return Number((values[0] * values[2] * (1 + values[1] / 100) * values[3]).toFixed(2));
}
function productDraft(product) {
  const productCurrency = product.currency || (Number(product.dollarAmount) > 0 ? 'USD' : 'INR');
  return { partCode: product.partCode || product.code || '', description: product.description || product.name || '', brand: product.brand || '', category: product.category || '', subCategory: product.subCategory || '', subSubCategory: product.subSubCategory || '', hsnCode: product.hsnCode || '', taxRate: product.taxRate ?? 18, unit: product.unit || 'Nos.', currency: productCurrency, mrp: product.mrp ?? product.salePrice ?? '', dollarAmount: productCurrency === 'USD' ? product.dollarAmount ?? '' : '', marginPercent: productCurrency === 'USD' ? product.marginPercent ?? '' : '' };
}
function productImageUrl(image) {
  if (!image) return '';
  return image.startsWith('http') ? image : `${API_URL}${image.replace(/^\/+/, '')}`;
}

function ProductSelect({ value, options, onChange, placeholder, disabled = false }) {
  return <Select className="antd-crm-select product-form-select" showSearch optionFilterProp="label" value={value === '' || value === null || value === undefined ? undefined : value} options={options} onChange={onChange} placeholder={placeholder} disabled={disabled} />;
}

function ProductMasterPanel({ products, setProducts, categories, setCategories, token }) {
  const permissionUser = getSession()?.user;
  const canCreate = can(permissionUser, 'products.create');
  const canEdit = can(permissionUser, 'products.edit');
  const canDelete = can(permissionUser, 'products.delete');
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('lookup') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [searching, setSearching] = useState(false);
  const searchRequestId = useRef(0);
  const savingRef = useRef(false);
  const tableWrapRef = useRef(null);
  const [status, setStatus] = useState('all');
  const [columnFilters, setColumnFilters] = useState({});
  const [sort, setSort] = useState(null);
  const [openColumnFilter, setOpenColumnFilter] = useState(null);
  const [filterOptions, setFilterOptions] = useState({});
  const [filterOptionSearch, setFilterOptionSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState(emptyProduct);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [bulkEditing, setBulkEditing] = useState(false);
  const [bulkDrafts, setBulkDrafts] = useState({});
  const [bulkOriginals, setBulkOriginals] = useState({});
  const [bulkImages, setBulkImages] = useState({});
  const bulkImagesRef = useRef({});
  const importInput = useRef(null);
  const importingRef = useRef(false);
  const [importPreview, setImportPreview] = useState(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [pricingSettings, setPricingSettings] = useState({ dollarRate: 1, multiplier: 1 });
  useEffect(() => {
    if (!openColumnFilter) return undefined;
    function closeOnOutsidePointer(event) {
      if (!event.target.closest('.product-column-filter')) setOpenColumnFilter(null);
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpenColumnFilter(null);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openColumnFilter]);
  const loadMoreRef = useInfiniteScroll({
    rootRef: tableWrapRef,
    hasMore: page < pagination.totalPages,
    loading: searching,
    onLoadMore: () => setPage((current) => current + 1),
  });
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const currentRequest = ++searchRequestId.current;
    const params = { page, limit: 20, status: status === 'all' ? undefined : status, search: debouncedSearch, ...(sort ? { sortBy: sort.key, sortOrder: sort.direction } : {}) };
    Object.entries(columnFilters).forEach(([key, value]) => { if (value) params[`filter_${key}`] = value; });
    setSearching(true);
    api.products(token, params)
      .then((response) => {
        if (currentRequest !== searchRequestId.current) return;
        setProducts((current) => page === 1 ? (response.products || []) : [...current, ...(response.products || []).filter((product) => !current.some((item) => String(item._id) === String(product._id)))]);
        setPagination(response.pagination || { page, total: response.products?.length || 0, totalPages: 1 });
      })
      .catch((error) => currentRequest === searchRequestId.current && toast.error(error.message))
      .finally(() => { if (currentRequest === searchRequestId.current) setSearching(false); });
  }, [columnFilters, debouncedSearch, page, setProducts, sort, status, token]);
  useEffect(() => {
    api.productFilterOptions(token).then((response) => setFilterOptions(response.options || {})).catch((error) => toast.error(error.message));
  }, [token]);
  useEffect(() => {
    api.pricingSettings(token).then((response) => setPricingSettings(response.settings || { dollarRate: 1, multiplier: 1 })).catch((error) => toast.error(error.message));
  }, [token]);
  useEffect(() => {
    if (!imageFile) { setImagePreview(productImageUrl(form.image)); return undefined; }
    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [form.image, imageFile]);
  useEffect(() => () => {
    Object.values(bulkImagesRef.current).forEach((image) => URL.revokeObjectURL(image.previewUrl));
  }, []);
  const filteredProducts = useMemo(() => products.filter((product) => {
    const matchesStatus = status === 'all' || (status === 'active' ? product.isActive !== false : product.isActive === false);
    const query = search.trim().toLowerCase();
    const searchable = [product.partCode, product.code, product.description, product.name, product.brand, product.category, product.subCategory, product.subSubCategory, product.hsnCode].filter(Boolean).join(' ').toLowerCase();
    return matchesStatus && (!query || searchable.includes(query));
  }), [products, search, status]);
  function setColumnSort(key, direction) {
    setSort({ key, direction });
    setPage(1);
    setOpenColumnFilter(null);
  }
  function setColumnFilter(key, value) {
    setColumnFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
    setOpenColumnFilter(null);
  }
  const displayedProducts = bulkEditing ? filteredProducts.filter((product) => bulkDrafts[product._id]) : filteredProducts;
  useEffect(() => {
    if (!bulkEditing || !products.length) return;
    setBulkOriginals((current) => {
      const additions = products.filter((product) => !current[product._id]);
      return additions.length ? { ...current, ...Object.fromEntries(additions.map((product) => [product._id, productDraft(product)])) } : current;
    });
    setBulkDrafts((current) => {
      const additions = products.filter((product) => !current[product._id]);
      return additions.length ? { ...current, ...Object.fromEntries(additions.map((product) => [product._id, productDraft(product)])) } : current;
    });
  }, [bulkEditing, products]);
  const categoryOptions = useMemo(() => {
    const options = categories.map((category) => ({ value: category.name, label: category.name }));
    if (form.category && !options.some((option) => option.value === form.category)) options.push({ value: form.category, label: `${form.category} (legacy)` });
    return options;
  }, [categories, form.category]);
  const selectedCategory = categories.find((category) => category.name === form.category);
  const subCategoryOptions = useMemo(() => {
    const options = (selectedCategory?.subCategories || []).map((item) => ({ value: item.name, label: item.name }));
    if (form.subCategory && !options.some((option) => option.value === form.subCategory)) options.push({ value: form.subCategory, label: `${form.subCategory} (legacy)` });
    return options;
  }, [form.subCategory, selectedCategory]);
  const selectedSubCategory = selectedCategory?.subCategories?.find((item) => item.name === form.subCategory);
  const subSubCategoryOptions = useMemo(() => {
    const options = (selectedSubCategory?.subSubCategories || []).map((item) => ({ value: item.name, label: item.name }));
    if (form.subSubCategory && !options.some((option) => option.value === form.subSubCategory)) options.push({ value: form.subSubCategory, label: `${form.subSubCategory} (legacy)` });
    return options;
  }, [form.subSubCategory, selectedSubCategory]);
  function startBulkEdit() {
    clearBulkImages();
    const drafts = Object.fromEntries(filteredProducts.map((product) => [product._id, productDraft(product)]));
    setBulkOriginals(drafts);
    setBulkDrafts(drafts);
    setBulkEditing(true);
  }
  function clearBulkImages() {
    Object.values(bulkImagesRef.current).forEach((image) => URL.revokeObjectURL(image.previewUrl));
    bulkImagesRef.current = {};
    setBulkImages({});
  }
  function cancelBulkEdit() { clearBulkImages(); setBulkEditing(false); setBulkDrafts({}); setBulkOriginals({}); }
  function chooseBulkImage(product, event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file.'); return; }
    if (file.size > 20 * 1024 * 1024) { toast.error('Image must be 20 MB or smaller.'); return; }
    const existing = bulkImagesRef.current[product._id];
    if (existing) URL.revokeObjectURL(existing.previewUrl);
    const next = { ...bulkImagesRef.current, [product._id]: { file, previewUrl: URL.createObjectURL(file) } };
    bulkImagesRef.current = next;
    setBulkImages(next);
  }
  function removeBulkImage(product) {
    const existing = bulkImagesRef.current[product._id];
    if (existing?.previewUrl) URL.revokeObjectURL(existing.previewUrl);
    const next = { ...bulkImagesRef.current, [product._id]: { file: null, previewUrl: '', remove: true } };
    bulkImagesRef.current = next;
    setBulkImages(next);
  }
  function updateBulkDraft(id, changes) {
    setBulkDrafts((current) => ({ ...current, [id]: { ...current[id], ...changes } }));
  }
  async function saveBulkEdit() {
    const changed = Object.entries(bulkOriginals)
      .map(([id, original]) => ({ _id: id, ...original }))
      .filter((product) => bulkImages[product._id] || editableFields.some((key) => String(bulkDrafts[product._id]?.[key] ?? '') !== String(bulkOriginals[product._id]?.[key] ?? '')));
    if (!changed.length) { cancelBulkEdit(); return; }
    for (const product of changed) {
      const draft = bulkDrafts[product._id];
      const priceAmount = draft.currency === 'USD' ? draft.dollarAmount : draft.mrp;
      if (!draft.partCode.trim() || !draft.description.trim() || !draft.category.trim() || calculateFinalRate(draft.currency, priceAmount, draft.marginPercent, pricingSettings) === null) {
        toast.error(`Check required fields and ${draft.currency === 'USD' ? 'USD price and margin' : 'INR price'} for ${product.partCode || product.code || 'this product'}.`);
        return;
      }
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const results = await Promise.allSettled(changed.map((product) => {
        const bulkDraft = bulkDrafts[product._id];
        const priceAmount = bulkDraft.currency === 'USD' ? bulkDraft.dollarAmount : bulkDraft.mrp;
        const draft = { ...bulkDraft, name: bulkDraft.description, dollarAmount: bulkDraft.currency === 'USD' ? bulkDraft.dollarAmount : 0, marginPercent: bulkDraft.currency === 'USD' ? bulkDraft.marginPercent : 0, mrp: calculateFinalRate(bulkDraft.currency, priceAmount, bulkDraft.marginPercent, pricingSettings), dollarRate: pricingSettings.dollarRate, priceMultiplier: pricingSettings.multiplier };
        const imageChange = bulkImages[product._id];
        const selectedImage = imageChange?.file;
        if (imageChange?.remove) return api.updateProduct(token, product._id, { ...draft, image: '' });
        if (!selectedImage) return api.updateProduct(token, product._id, draft);
        const payload = new FormData();
        Object.entries(draft).forEach(([key, value]) => { if (value !== undefined && value !== null) payload.append(key, String(value)); });
        payload.set('image', selectedImage);
        return api.updateProduct(token, product._id, payload);
      }));
      const updated = results.filter((result) => result.status === 'fulfilled').map((result) => result.value.product);
      if (updated.length) {
        const byId = new Map(updated.map((product) => [String(product._id), product]));
        setProducts((current) => current.map((product) => byId.get(String(product._id)) || product));
        setBulkOriginals((current) => ({ ...current, ...Object.fromEntries(updated.map((product) => [product._id, productDraft(product)])) }));
        setBulkDrafts((current) => ({ ...current, ...Object.fromEntries(updated.map((product) => [product._id, productDraft(product)])) }));
        const nextImages = { ...bulkImagesRef.current };
        updated.forEach((product) => {
          if (nextImages[product._id]) URL.revokeObjectURL(nextImages[product._id].previewUrl);
          delete nextImages[product._id];
        });
        bulkImagesRef.current = nextImages;
        setBulkImages(nextImages);
      }
      const failed = results.filter((result) => result.status === 'rejected');
      if (failed.length) {
        const firstFailure = results.findIndex((result) => result.status === 'rejected');
        toast.error(`${failed.length} product${failed.length === 1 ? '' : 's'} could not be saved. ${changed[firstFailure].partCode || changed[firstFailure].code}: ${results[firstFailure].reason.message}`);
      } else {
        cancelBulkEdit();
        toast.success(`${updated.length} product${updated.length === 1 ? '' : 's'} updated successfully.`);
      }
    } finally { savingRef.current = false; setSaving(false); }
  }
  function bulkInput(product, key, props = {}) {
    if (key === 'mrp') {
      const draft = bulkDrafts[product._id] || {};
      const priceKey = draft.currency === 'USD' ? 'dollarAmount' : 'mrp';
      const finalRate = calculateFinalRate(draft.currency, draft[priceKey], draft.marginPercent, pricingSettings);
      return <div className="product-bulk-rate"><div><label><span>{draft.currency === 'USD' ? '$' : '₹'}</span><input className="product-bulk-input" aria-label={`${draft.currency} price for ${product.partCode || product.code}`} required min="0" step="any" inputMode="decimal" type="number" value={draft[priceKey] ?? ''} onChange={(event) => updateBulkDraft(product._id, { [priceKey]: event.target.value })} placeholder="0.00" /></label>{draft.currency === 'USD' && <label><span>%</span><input className="product-bulk-input" aria-label={`Margin percentage for ${product.partCode || product.code}`} required min="0" step="any" inputMode="decimal" type="number" value={draft.marginPercent ?? ''} onChange={(event) => updateBulkDraft(product._id, { marginPercent: event.target.value })} placeholder="Margin" /></label>}</div><strong className={finalRate === null ? 'invalid' : ''}>{finalRate === null ? 'Enter valid pricing' : currency.format(finalRate)}</strong></div>;
    }
    return <input className="product-bulk-input" aria-label={`${key} for ${product.partCode || product.code}`} {...props} value={bulkDrafts[product._id]?.[key] ?? ''} onChange={(event) => updateBulkDraft(product._id, { [key]: key === 'partCode' ? event.target.value.toUpperCase() : event.target.value })} />;
  }
  function bulkSelect(product, key, options, placeholder, extra = {}) {
    return <ProductSelect value={bulkDrafts[product._id]?.[key]} options={options} placeholder={placeholder} disabled={extra.disabled} onChange={(value) => updateBulkDraft(product._id, { [key]: value, ...(key === 'category' ? { subCategory: '', subSubCategory: '' } : key === 'subCategory' ? { subSubCategory: '' } : key === 'currency' ? { ...(value === 'INR' ? { mrp: '', marginPercent: 0 } : { dollarAmount: '', marginPercent: '' }) } : {}) })} />;
  }
  function downloadProductsCsv(items, filename) {
    const url = URL.createObjectURL(new Blob([exportProductsCsv(items)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function loadAllProducts() {
    const allProducts = [];
    let exportPage = 1;
    let totalPages = 1;
    do {
      const response = await api.products(token, { page: exportPage, limit: 1000 });
      allProducts.push(...(response.products || []));
      totalPages = response.pagination?.totalPages || 1;
      exportPage += 1;
    } while (exportPage <= totalPages);
    return allProducts;
  }
  async function exportProducts() {
    setExporting(true);
    try {
      const allProducts = await loadAllProducts();
      downloadProductsCsv(allProducts, 'products-export.csv');
      toast.success(`${allProducts.length} product${allProducts.length === 1 ? '' : 's'} exported.`);
    } catch (error) { toast.error(error.message); } finally { setExporting(false); }
  }
  async function selectImportFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { toast.error('Choose a CSV file.'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('CSV file must be 5 MB or smaller.'); return; }
    try {
      const preview = importProductsCsv(await file.text());
      setImportPreview({ ...preview, fileName: file.name, result: null });
    } catch (error) { toast.error(error.message); }
  }
  async function submitImport() {
    if (!importPreview || (!importPreview.products.length && !importPreview.categories.length)) return;
    if (importingRef.current) return;
    importingRef.current = true;
    setImporting(true);
    const failures = [];
    let created = 0;
    let updated = 0;
    try {
      const categoryResult = await api.syncCategoriesFromProducts(token, importPreview.categories);
      setCategories(categoryResult.categories || []);
      const existing = new Map((await loadAllProducts()).map((product) => [String(product.partCode || product.code || '').toUpperCase(), product]));
      for (let offset = 0; offset < importPreview.products.length; offset += 5) {
        const batch = importPreview.products.slice(offset, offset + 5);
        const results = await Promise.allSettled(batch.map((product) => {
          const match = existing.get(product.partCode);
          const payload = { ...product, name: product.description, dollarRate: pricingSettings.dollarRate, priceMultiplier: pricingSettings.multiplier };
          if (!match) return api.createProduct(token, payload);
          if (!payload.image) delete payload.image;
          return api.updateProduct(token, match._id, payload);
        }));
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') {
            if (existing.has(batch[index].partCode)) updated += 1;
            else created += 1;
          }
          else failures.push(`Row ${batch[index].rowNumber} (${batch[index].partCode}): ${result.reason.message}`);
        });
      }
      setImportPreview((current) => ({ ...current, result: { created, updated, failures, categories: categoryResult.created } }));
      if (created || updated) {
        setStatus('all'); setSearch(''); setPage(1);
        const response = await api.products(token, { page: 1, limit: 20 });
        setProducts(response.products || []);
        setPagination(response.pagination || { page: 1, total: response.products?.length || 0, totalPages: 1 });
      }
      if (failures.length) toast.error(`${created} created, ${updated} updated; ${failures.length} failed. See the import results.`);
      else toast.success(`${created} created, ${updated} updated; categories synced.`);
    } catch (error) { toast.error(error.message); } finally { importingRef.current = false; setImporting(false); }
  }
  function handleFileAction({ key }) {
    if (key === 'import') importInput.current?.click();
    else if (key === 'export') exportProducts();
    else if (key === 'template') downloadProductsCsv([], 'products-blank-template.csv');
  }
  const fileMenu = {
    items: [
      ...(canCreate && canEdit ? [{ key: 'import', icon: <Upload size={16} />, label: 'Import CSV' }] : []),
      { key: 'export', icon: <Download size={16} />, label: 'Export products' },
      { key: 'template', icon: <FileDown size={16} />, label: 'Blank template (column names only)' },
    ],
    onClick: handleFileAction,
  };
  function openCreate() { setForm({ ...emptyProduct }); setImageFile(null); setDialog({ mode: 'create' }); }
  function openEdit(product) { setForm({ ...productDraft(product), image: product.image || '', isActive: product.isActive !== false }); setImageFile(null); setDialog({ mode: 'edit', product }); }
  function chooseImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file.'); event.target.value = ''; return; }
    if (file.size > 20 * 1024 * 1024) { toast.error('Image must be 20 MB or smaller.'); event.target.value = ''; return; }
    setImageFile(file);
  }
  function removeImage() {
    setImageFile(null);
    setForm((current) => ({ ...current, image: '' }));
  }
  async function submitProduct(event) {
    event.preventDefault();
    const enteredPrice = form.currency === 'USD' ? form.dollarAmount : form.mrp;
    if (!form.partCode.trim() || !form.description.trim() || !form.category.trim() || enteredPrice === '') { toast.error('Part code, description, category, currency, and price are required.'); return; }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const mode = dialog.mode;
      const payload = new FormData();
      Object.entries({ ...form, dollarAmount: form.currency === 'USD' ? form.dollarAmount : 0, marginPercent: form.currency === 'USD' ? form.marginPercent : 0, mrp: calculatedRate, dollarRate: pricingSettings.dollarRate, priceMultiplier: pricingSettings.multiplier }).forEach(([key, value]) => { if (value !== undefined && value !== null) payload.append(key, String(value)); });
      if (imageFile) payload.set('image', imageFile);
      const result = mode === 'create' ? await api.createProduct(token, payload) : await api.updateProduct(token, dialog.product._id, payload);
      setProducts((current) => mode === 'create' ? [result.product, ...current.filter((product) => String(product._id) !== String(result.product._id))] : current.map((product) => String(product._id) === String(result.product._id) ? result.product : product));
      setStatus('all'); setSearch(''); setPage(1); setImageFile(null); setDialog(null); toast.success(mode === 'create' ? 'Product added successfully.' : 'Product updated successfully.');
    } catch (error) { toast.error(error.message); } finally { savingRef.current = false; setSaving(false); }
  }
  async function deleteProduct() { setSaving(true); try { await api.deleteProduct(token, dialog.product._id); setProducts((current) => current.filter((product) => product._id !== dialog.product._id)); setDialog(null); toast.success('Product deleted successfully.'); } catch (error) { toast.error(error.message); } finally { setSaving(false); } }
  const priceAmount = form.currency === 'USD' ? form.dollarAmount : form.mrp;
  const calculatedRate = (calculateFinalRate(form.currency, priceAmount, form.marginPercent, pricingSettings) ?? 0).toFixed(2);
  const field = (key, label, props = {}) => <>{<label>{label}<input {...props} disabled={key === 'mrp'} readOnly={key === 'mrp'} value={key === 'mrp' ? calculatedRate : form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>}{key === 'description' && <><label>Currency *<ProductSelect value={form.currency} options={currencyOptions} onChange={(productCurrency) => setForm({ ...form, currency: productCurrency, ...(productCurrency === 'USD' ? { dollarAmount: '', marginPercent: '' } : { mrp: '', marginPercent: 0 }) })} /></label><label>{form.currency === 'USD' ? 'Price (USD) *' : 'Price (INR) *'}<input required min="0" step="any" inputMode="decimal" type="number" value={priceAmount} onChange={(event) => setForm({ ...form, [form.currency === 'USD' ? 'dollarAmount' : 'mrp']: event.target.value })} placeholder="0.00" /></label>{form.currency === 'USD' && <label>Margin percentage *<input required min="0" step="any" inputMode="decimal" type="number" value={form.marginPercent} onChange={(event) => setForm({ ...form, marginPercent: event.target.value })} placeholder="0" /></label>}</>}</>;
  function columnHeader(column) {
    const selectedValue = columnFilters[column.key] || '';
    const options = filterOptions[column.key] || [];
    const visibleOptions = options.filter((option) => option.toLowerCase().includes(filterOptionSearch.trim().toLowerCase()));
    const isFilterOpen = openColumnFilter === column.key;
    return <th key={column.key}><div className="product-column-heading"><span>{column.label}</span><button type="button" className={`product-column-menu-button${selectedValue || sort?.key === column.key ? ' active' : ''}`} title={`${column.label} options`} aria-label={`${column.label} filter and sort options`} aria-expanded={isFilterOpen} onClick={() => { setFilterOptionSearch(''); setOpenColumnFilter(isFilterOpen ? null : column.key); }}><ArrowDownUp size={14} /></button>{isFilterOpen && <div className="product-column-filter" onClick={(event) => event.stopPropagation()}><div className="product-column-menu-title"><span>Column options</span><small>{column.label}</small></div><div className="product-column-menu-section"><span className="product-column-menu-label">Sort order</span><div className="product-column-sort-options"><button type="button" className={sort?.key === column.key && sort.direction === 'asc' ? 'selected' : ''} onClick={() => setColumnSort(column.key, 'asc')}><ArrowDownAZ size={16} /><span>A to Z</span>{sort?.key === column.key && sort.direction === 'asc' && <small>Active</small>}</button><button type="button" className={sort?.key === column.key && sort.direction === 'desc' ? 'selected' : ''} onClick={() => setColumnSort(column.key, 'desc')}><ArrowUpAZ size={16} /><span>Z to A</span>{sort?.key === column.key && sort.direction === 'desc' && <small>Active</small>}</button></div></div><div className="product-column-menu-section"><div className="product-column-filter-heading"><span className="product-column-menu-label">Filter by value</span>{selectedValue && <button type="button" onClick={() => setColumnFilter(column.key, '')}>Clear</button>}</div><input className="product-column-filter-search" type="search" aria-label={`Search ${column.label} values`} placeholder="Search values…" value={filterOptionSearch} onChange={(event) => setFilterOptionSearch(event.target.value)} /><div className="product-column-filter-list" role="listbox" aria-label={`${column.label} values`}><button type="button" role="option" aria-selected={!selectedValue} className={!selectedValue ? 'selected' : ''} onClick={() => setColumnFilter(column.key, '')}><span>All values</span>{!selectedValue && <span className="product-column-filter-check">✓</span>}</button>{visibleOptions.map((option) => <button key={option} type="button" role="option" aria-selected={selectedValue === option} className={selectedValue === option ? 'selected' : ''} title={option} onClick={() => setColumnFilter(column.key, option)}><span>{option}</span>{selectedValue === option && <span className="product-column-filter-check">✓</span>}</button>)}{visibleOptions.length === 0 && <p>No matching values</p>}</div></div></div>}</div></th>;
  }
  return <div className="crm-content-inner product-master-page">
    <div className="section-heading"><div><h1>Products</h1><p>Maintain the product catalogue used across the CRM.</p></div><div className="product-heading-actions"><input ref={importInput} type="file" accept=".csv,text/csv" className="product-import-input" aria-label="Choose product CSV file" onChange={selectImportFile} />{bulkEditing ? <><button className="secondary-action" type="button" disabled={saving} onClick={cancelBulkEdit}>Cancel</button><button className="primary-action" type="button" disabled={saving} onClick={saveBulkEdit}><Save size={17} />{saving ? 'Saving…' : 'Save changes'}</button></> : <><Dropdown menu={fileMenu} trigger={['click']} placement="bottomRight" overlayClassName="product-file-menu"><button className="secondary-action product-files-button" type="button" disabled={importing || exporting}><FileDown size={17} />Import / export<ChevronDown size={15} /></button></Dropdown>{canEdit && <button className="secondary-action" type="button" disabled={!filteredProducts.length} onClick={startBulkEdit}><Edit3 size={17} />Bulk edit</button>}{canCreate && <button className="primary-action" type="button" onClick={openCreate}><Plus size={17} />Add product</button>}</>}</div></div>
    <div className="product-toolbar"><div className="user-tabs product-status-tabs"><button className={status === 'all' ? 'active' : ''} type="button" onClick={() => { setStatus('all'); setPage(1); }}>All products</button><button className={status === 'active' ? 'active' : ''} type="button" onClick={() => { setStatus('active'); setPage(1); }}>Active</button><button className={status === 'inactive' ? 'active' : ''} type="button" onClick={() => { setStatus('inactive'); setPage(1); }}>Inactive</button></div><label className="user-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search part code, description, brand" /></label></div>
    {bulkEditing && <p className="product-bulk-hint">Editing {displayedProducts.length} matching product{displayedProducts.length === 1 ? '' : 's'} ({Object.keys(bulkDrafts).length} loaded this session). Search, filter, or scroll to load more products; your edits are kept until you save or cancel.</p>}
    <div className="product-table-wrap" ref={tableWrapRef}><span className="loading-sr-only" role="status">{searching && page === 1 ? 'Loading products' : ''}</span><table className={`product-table${bulkEditing ? ' bulk-editing' : ''}`}><thead><tr><th scope="col">S.No.</th>{productColumns.map(columnHeader)}{!bulkEditing && <th className="actions-heading">Actions</th>}</tr></thead><tbody>{searching && page === 1 ? <TableSkeletonRows columns={productColumns.length + 1 + Number(!bulkEditing)} /> : displayedProducts.length ? displayedProducts.map((product, index) => {
      const draft = bulkDrafts[product._id];
      const rowCategory = categories.find((category) => category.name === draft?.category);
      const rowCategories = categories.map((category) => ({ value: category.name, label: category.name }));
      if (draft?.category && !rowCategories.some((option) => option.value === draft.category)) rowCategories.push({ value: draft.category, label: `${draft.category} (legacy)` });
      const rowSubCategories = (rowCategory?.subCategories || []).map((item) => ({ value: item.name, label: item.name }));
      if (draft?.subCategory && !rowSubCategories.some((option) => option.value === draft.subCategory)) rowSubCategories.push({ value: draft.subCategory, label: `${draft.subCategory} (legacy)` });
      const rowSubCategory = rowCategory?.subCategories?.find((item) => item.name === draft?.subCategory);
      const rowSubSubCategories = (rowSubCategory?.subSubCategories || []).map((item) => ({ value: item.name, label: item.name }));
      if (draft?.subSubCategory && !rowSubSubCategories.some((option) => option.value === draft.subSubCategory)) rowSubSubCategories.push({ value: draft.subSubCategory, label: `${draft.subSubCategory} (legacy)` });
      const bulkImage = bulkImages[product._id];
      const displayedImage = bulkImage?.remove ? '' : bulkImage?.previewUrl || productImageUrl(product.image);
      return <tr key={product._id} data-record-id={product._id}><td>{index + 1}</td><td>{bulkEditing ? <div className="product-bulk-image-control"><label className="product-bulk-image" title="Choose a new product image">{displayedImage ? <img src={displayedImage} alt={product.description || product.name || 'Product'} /> : <Package size={17} />}<span><Upload size={12} /></span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label={`Upload image for ${product.partCode || product.code || 'product'}`} onChange={(event) => chooseBulkImage(product, event)} /></label>{displayedImage && <button type="button" title="Remove product image" aria-label={`Remove image for ${product.partCode || product.code || 'product'}`} onClick={() => removeBulkImage(product)}><X size={12} /></button>}</div> : <button className={`product-table-image${product.image ? ' clickable' : ''}`} type="button" disabled={!product.image} title={product.image ? 'Preview image' : 'No image uploaded'} onClick={() => product.image && setDialog({ mode: 'preview', product })}>{product.image ? <img src={productImageUrl(product.image)} alt={product.description || product.name || 'Product'} /> : <Package size={17} />}</button>}</td><td>{bulkEditing ? bulkInput(product, 'partCode', { maxLength: 40, required: true }) : <span className="product-code">{product.partCode || product.code || '—'}</span>}</td><td>{bulkEditing ? bulkInput(product, 'description', { maxLength: 1000, required: true }) : <div className="product-name-cell"><div><strong>{product.description || product.name || '—'}</strong></div></div>}</td><td>{bulkEditing ? bulkInput(product, 'brand', { maxLength: 80 }) : product.brand || '—'}</td><td>{bulkEditing ? bulkSelect(product, 'category', rowCategories, 'Category') : product.category || '—'}</td><td>{bulkEditing ? bulkSelect(product, 'subCategory', rowSubCategories, 'Sub category', { disabled: !draft?.category }) : product.subCategory || '—'}</td><td>{bulkEditing ? bulkSelect(product, 'subSubCategory', rowSubSubCategories, 'Sub-sub category', { disabled: !draft?.subCategory }) : product.subSubCategory || '—'}</td><td>{bulkEditing ? bulkInput(product, 'hsnCode', { maxLength: 20 }) : product.hsnCode || '—'}</td><td>{bulkEditing ? bulkSelect(product, 'taxRate', taxOptions, 'GST') : `${product.taxRate ?? 0}%`}</td><td>{bulkEditing ? bulkSelect(product, 'unit', unitOptions, 'Unit') : product.unit || 'Nos.'}</td><td>{bulkEditing ? bulkSelect(product, 'currency', currencyOptions, 'Currency') : product.currency || (Number(product.dollarAmount) > 0 ? 'USD' : 'INR')}</td><td>{bulkEditing ? bulkInput(product, 'mrp', { type: 'number', min: '0', step: '0.01', required: true }) : <strong className="selling-price">{currency.format(Number(product.mrp ?? product.salePrice ?? 0))}</strong>}</td>{!bulkEditing && <td><div className="table-actions">{canEdit && <button className="icon-action edit" type="button" title="Edit product" aria-label="Edit product" onClick={() => openEdit(product)}><Edit3 size={16} /></button>}{canDelete && <button className="icon-action delete" type="button" title="Delete product" aria-label="Delete product" onClick={() => setDialog({ mode: 'delete', product })}><Trash2 size={16} /></button>}</div></td>}</tr>;
    }) : <tr><td className="empty-table" colSpan={productColumns.length + 1 + Number(!bulkEditing)}>No products match your filters.</td></tr>}</tbody></table><div ref={loadMoreRef} className="infinite-scroll-status" aria-live="polite">{searching && page === 1 ? <span>Loading products…</span> : searching && page > 1 ? <><LoaderCircle size={15} />Loading more products…</> : <span>{displayedProducts.length} of {pagination.total || 0} products</span>}</div></div>
    {importPreview && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !importing && setImportPreview(null)}><div className="confirm-modal product-import-modal" role="dialog" aria-modal="true" aria-labelledby="product-import-title"><div className="modal-heading"><div><span className="dashboard-kicker">Product catalogue</span><h2 id="product-import-title">Import products</h2></div><button className="modal-close" type="button" disabled={importing} aria-label="Close import preview" onClick={() => setImportPreview(null)}><X size={18} /></button></div><p><strong>{importPreview.fileName}</strong></p>{importPreview.result ? <><p>{importPreview.result.created} created, {importPreview.result.updated} updated; {importPreview.result.categories.categories} categories, {importPreview.result.categories.subCategories} sub categories, and {importPreview.result.categories.subSubCategories} sub-sub categories added. {importPreview.result.failures.length + importPreview.errors.length} product rows skipped or failed.</p>{(importPreview.result.failures.length > 0 || importPreview.errors.length > 0) && <ul className="product-import-errors">{[...importPreview.errors, ...importPreview.result.failures].map((error) => <li key={error}>{error}</li>)}</ul>}</> : <><p>{importPreview.products.length} valid product{importPreview.products.length === 1 ? '' : 's'} ready to import, plus {importPreview.categories.length} category path{importPreview.categories.length === 1 ? '' : 's'} from the file. Categories sync even when a product row is skipped. Existing Part Codes will be updated; new Part Codes will be created. USD prices use the current dollar rate, margin, and multiplier; INR prices are saved directly without conversion. Include Currency (USD or INR) and Price columns. Margin applies only to USD; GST defaults to 18, Unit defaults to Nos., and Active defaults to Yes when blank.</p>{importPreview.errors.length > 0 && <ul className="product-import-errors">{importPreview.errors.map((error) => <li key={error}>{error}</li>)}</ul>}{!importPreview.products.length && !importPreview.categories.length && !importPreview.errors.length && <p>This file has only headers. Add product rows before importing.</p>}</>}<div className="modal-footer"><button className="secondary-action" type="button" disabled={importing} onClick={() => setImportPreview(null)}>{importPreview.result ? 'Close' : 'Cancel'}</button>{!importPreview.result && <button className="primary-action" type="button" disabled={importing || (!importPreview.products.length && !importPreview.categories.length)} onClick={submitImport}>{importing ? 'Importing…' : importPreview.products.length ? `Import ${importPreview.products.length} products and sync categories` : 'Sync categories'}</button>}</div></div></div>}
    {dialog && ['create', 'edit'].includes(dialog.mode) && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDialog(null)}><form className="user-modal product-modal" onSubmit={submitProduct}><div className="modal-heading"><div><span className="dashboard-kicker">Product catalogue</span><h2>{dialog.mode === 'create' ? 'Add a new product' : 'Edit product details'}</h2></div><button className="modal-close" type="button" aria-label="Close" onClick={() => setDialog(null)}><X size={18} /></button></div><div className="product-image-upload"><div className="product-image-preview">{imagePreview ? <img src={imagePreview} alt="Product preview" /> : <Package size={28} />}</div><div className="product-image-actions"><label className="secondary-action product-image-button"><Plus size={15} />{imageFile || form.image ? 'Change image' : 'Upload image'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={chooseImage} /></label>{imagePreview && <button className="secondary-action product-image-remove" type="button" onClick={removeImage}><Trash2 size={15} />Remove image</button>}</div><small>PNG, JPG, WEBP or GIF · maximum 20 MB</small></div><div className="modal-fields product-fields">
      <label>Part Code *<input required maxLength="40" value={form.partCode} onChange={(event) => setForm({ ...form, partCode: event.target.value.toUpperCase() })} placeholder="Example: JB-001" /></label>
      {field('description', 'Desc *', { required: true, maxLength: 1000, placeholder: 'Enter product description' })}{field('hsnCode', 'HSN Code', { maxLength: 20, placeholder: 'Enter HSN code' })}{field('brand', 'Brand', { maxLength: 80, placeholder: 'Enter brand' })}<label>Category *<ProductSelect value={form.category} options={categoryOptions} placeholder="Select category" onChange={(category) => setForm({ ...form, category, subCategory: '', subSubCategory: '' })} /></label><label>Sub category<ProductSelect value={form.subCategory} options={subCategoryOptions} placeholder={form.category ? 'Select sub category' : 'Select category first'} disabled={!form.category} onChange={(subCategory) => setForm({ ...form, subCategory, subSubCategory: '' })} /></label><label>Sub-sub category<ProductSelect value={form.subSubCategory} options={subSubCategoryOptions} placeholder={form.subCategory ? 'Select sub-sub category' : 'Select sub category first'} disabled={!form.subCategory} onChange={(subSubCategory) => setForm({ ...form, subSubCategory })} /></label><label>GST *<ProductSelect value={form.taxRate} options={taxOptions} onChange={(taxRate) => setForm({ ...form, taxRate })} /></label><label>Unit *<ProductSelect value={form.unit} options={unitOptions} onChange={(unit) => setForm({ ...form, unit })} /></label>{field('mrp', 'Final rate (INR) *', { required: true, min: '0', step: '0.01', type: 'number', placeholder: '0.00' })}
    </div><div className="modal-footer"><button className="secondary-action" disabled={saving} type="button" onClick={() => setDialog(null)}>Cancel</button><LoadingButton loading={saving} loadingText={dialog.mode === 'create' ? 'Creating product…' : 'Saving changes…'}>{dialog.mode === 'create' ? 'Create product' : 'Save changes'}</LoadingButton></div></form></div>}
    {dialog?.mode === 'preview' && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDialog(null)}><div className="confirm-modal product-preview-modal"><div className="modal-heading"><div><span className="dashboard-kicker">Product image</span><h2>{dialog.product.description || dialog.product.name || 'Product preview'}</h2></div><button className="modal-close" type="button" aria-label="Close image preview" onClick={() => setDialog(null)}><X size={18} /></button></div><img className="product-large-preview" src={productImageUrl(dialog.product.image)} alt={dialog.product.description || dialog.product.name || 'Product'} /></div></div>}
    {dialog?.mode === 'delete' && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDialog(null)}><div className="confirm-modal"><div className="confirm-icon"><Trash2 size={20} /></div><h2>Delete this product?</h2><p>This will permanently remove <strong>{dialog.product.description || dialog.product.name}</strong> from Product Master.</p><div className="modal-footer"><button className="secondary-action" type="button" onClick={() => setDialog(null)}>Cancel</button><button className="danger-action" disabled={saving} type="button" onClick={deleteProduct}>{saving ? 'Deleting…' : 'Delete product'}</button></div></div></div>}
  </div>;
}

export default ProductMasterPanel;
