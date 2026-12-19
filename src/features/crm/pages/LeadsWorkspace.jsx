import { useEffect, useRef, useState } from "react";
import { DatePicker, Select } from "antd";
import dayjs from "dayjs";
import { createRoot } from "react-dom/client";
import { toast } from "react-toastify";
import { Edit3, FilePlus2, LoaderCircle, Mic, MicOff, Plus, Search, Trash2, X } from "lucide-react";
import indiaLocations from "../../../data/indiaLocations.json";
import { api, getSession } from "../../../services/api.js";
import { can } from "../../../utils/permissions.js";
import { AntDatePicker, AssigneeDropdown, LeadDropdown, PhoneLink } from "../CrmControls.jsx";
import { formatDisplayDate } from "../CrmUtils.jsx";
import { navigate } from "../../../utils/navigation.js";
import useInfiniteScroll from "../../../hooks/useInfiniteScroll.js";
import LoadingButton from "../../../components/LoadingButton.jsx";
import TableSkeletonRows from "../../../components/TableSkeletonRows.jsx";

const emptyCompanyPerson = { name: "", role: "", number: "", email: "" };

function normalizeCompanyPersons(companyPersons = []) {
  return companyPersons
    .map((person) => {
      const normalized = {
        name: (person.name || "").trim(),
        role: (person.role || person.designation || "").trim(),
        number: (person.number || person.contactNumber || "").trim(),
        email: (person.email || "").trim(),
      };
      if (!Object.values(normalized).some(Boolean)) return null;
      return person._id ? { ...normalized, _id: person._id } : normalized;
    })
    .filter(Boolean);
}

function formatLeadDate(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return [String(date.getDate()).padStart(2, "0"), String(date.getMonth() + 1).padStart(2, "0"), date.getFullYear()].join("/");
}

function LeadOptionManager({ type, label, options, token, onClose, onChanged }) {
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  async function saveOption(event) {
    event.preventDefault();
    if (!value.trim()) return;
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = editing
        ? await api.updateLeadOption(token, editing._id, { value })
        : await api.createLeadOption(token, { type, value });
      onChanged(editing ? options.map((item) => item._id === result.option._id ? result.option : item) : [...options, result.option]);
      setValue(""); setEditing(null); toast.success(editing ? "Dropdown value updated." : "Dropdown value added.");
    } catch (error) { toast.error(error.message); }
    finally { savingRef.current = false; setSaving(false); }
  }
  async function removeOption(option) {
    try {
      await api.deleteLeadOption(token, option._id);
      onChanged(options.filter((item) => item._id !== option._id));
      toast.success("Dropdown value deleted.");
    } catch (error) { toast.error(error.message); }
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}><div className="confirm-modal lead-option-modal"><div className="modal-heading"><div><span className="dashboard-kicker">Lead configuration</span><h2>{label} values</h2></div><button className="modal-close" disabled={saving} type="button" aria-label="Close" onClick={onClose}><X size={18} /></button></div><form className="lead-option-form" onSubmit={saveOption}><input value={value} onChange={(event) => setValue(event.target.value)} placeholder={`Add ${label.toLowerCase()}`} /><LoadingButton loading={saving} loadingText={editing ? "Saving..." : "Adding..."}>{editing ? "Save" : "Add"}</LoadingButton>{editing && <button className="secondary-action" disabled={saving} type="button" onClick={() => { setEditing(null); setValue(""); }}>Cancel</button>}</form><div className="lead-option-list">{options.map((option) => <div className="lead-option-row" key={option._id}><span>{option.value}</span><button className="lead-option-icon edit" type="button" title={`Edit ${option.value}`} aria-label={`Edit ${option.value}`} onClick={() => { setEditing(option); setValue(option.value); }}><Edit3 size={15} /></button><button className="lead-option-icon delete" type="button" title={`Delete ${option.value}`} aria-label={`Delete ${option.value}`} onClick={() => removeOption(option)}><Trash2 size={15} /></button></div>)}</div></div></div>;
}

function LeadsPanel({ leads, setLeads, selectedLeadIds, setSelectedLeadIds, isAdmin, users, token, currentUser, leadOptions, setLeadOptions }) {
  const permissionUser = getSession()?.user;
  const canCreate = can(permissionUser, 'leads.create');
  const canEdit = can(permissionUser, 'leads.edit');
  const canDelete = can(permissionUser, 'leads.delete');
  const canCreateQuotation = can(permissionUser, 'quotations.create');
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("lookup") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [searching, setSearching] = useState(false);
  const searchRequestId = useRef(0);
  const leadSavingRef = useRef(false);
  const followUpSavingRef = useRef(false);
  const tableWrapRef = useRef(null);
  const [status, setStatus] = useState("All");
  const [dateRange, setDateRange] = useState("all");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [savingLead, setSavingLead] = useState(false);
  const [savingFollowUp, setSavingFollowUp] = useState(false);
  const loadMoreRef = useInfiniteScroll({
    rootRef: tableWrapRef,
    hasMore: page < pagination.totalPages,
    loading: searching,
    onLoadMore: () => setPage((current) => current + 1),
  });
  const [dialog, setDialog] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState(null);
  const [optionDialog, setOptionDialog] = useState(null);
  const [followUpDialog, setFollowUpDialog] = useState(null);
  const [isVoiceTyping, setIsVoiceTyping] = useState(false);
  const speechRecognitionRef = useRef(null);
  const voiceBaseDescriptionRef = useRef("");
  const [followUpForm, setFollowUpForm] = useState({
    date: "",
    description: "",
    nextDate: "",
  });
  const [sendingFollowUp, setSendingFollowUp] = useState(null);
  const [form, setForm] = useState({
    company: "",
    gstNumber: "",
    address1: "",
    address2: "",
    area: "",
    city: "",
    state: "",
    website: "",
    customerType: "",
    segment: "",
    companyPersons: [{ ...emptyCompanyPerson }],
    leadSource: "",
    assignedTo: "",
    stage: "New",
    nextFollowUp: "",
  });
  const filteredLeads = leads;
  useEffect(() => { setSelectedLeadIds([]); }, [leads, setSelectedLeadIds]);
  const assignableUsers = isAdmin
    ? users
    : [{ _id: currentUser.id, name: currentUser.name, roleLabel: "User" }];
  function optionsFor(type) {
    const saved = leadOptions.filter((option) => option.type === type).map((option) => option.value);
    return saved;
  }
  function updateOptionList(nextOptions) {
    setLeadOptions((current) => [...current.filter((option) => option.type !== optionDialog), ...nextOptions]);
  }
  function updateCompanyPerson(index, changes) {
    setForm((current) => ({ ...current, companyPersons: current.companyPersons.map((person, personIndex) => personIndex === index ? { ...person, ...changes } : person) }));
  }
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const params = { page, limit: 10, status: status === "All" ? undefined : status, search: debouncedSearch };
    if (dateRange !== "all") {
      if (dateRange === "month") {
        params.dateFrom = dayjs().startOf("month").format("YYYY-MM-DD");
        params.dateTo = dayjs().add(1, "month").startOf("month").format("YYYY-MM-DD");
      } else if (dateRange === "lastMonth") {
        params.dateFrom = dayjs().subtract(1, "month").startOf("month").format("YYYY-MM-DD");
        params.dateTo = dayjs().startOf("month").format("YYYY-MM-DD");
      } else if (dateRange === "lastYear") {
        params.dateFrom = dayjs().subtract(1, "year").startOf("year").format("YYYY-MM-DD");
        params.dateTo = dayjs().startOf("year").format("YYYY-MM-DD");
      } else {
        params.dateTo = dayjs().add(1, "day").format("YYYY-MM-DD");
        params.dateFrom = (dateRange === "today" ? dayjs() : dayjs().subtract(Number(dateRange) - 1, "day")).format("YYYY-MM-DD");
      }
    }
    const currentRequest = ++searchRequestId.current;
    setSearching(true);
    api.leads(token, params)
      .then((response) => {
        if (currentRequest !== searchRequestId.current) return;
        setLeads((current) => page === 1 ? response.leads : [...current, ...response.leads.filter((lead) => !current.some((item) => String(item._id) === String(lead._id)))]);
        setPagination(response.pagination || { page, limit: 10, total: response.leads.length, totalPages: 1 });
      })
      .catch((error) => currentRequest === searchRequestId.current && toast.error(error.message))
      .finally(() => { if (currentRequest === searchRequestId.current) setSearching(false); });
  }, [dateRange, debouncedSearch, page, setLeads, status, token]);
  function commitLeads(nextLeads) {
    setLeads([...nextLeads]);
  }
  useEffect(() => {
    function refreshLeads(event) {
      const nextLeads = event.detail?.leads;
      if (!Array.isArray(nextLeads)) return;
      setLeads([...nextLeads]);
    }
    window.addEventListener("jb:leads-refreshed", refreshLeads);
    return () => window.removeEventListener("jb:leads-refreshed", refreshLeads);
  }, [setLeads]);
  const initialLeadDate = form.nextFollowUp;
  useEffect(() => {
    if (!dialog || !["create", "edit"].includes(dialog.mode)) return undefined;
    const fields = document.querySelector(".lead-modal .modal-fields");
    if (!fields || fields.querySelector(".lead-date-field")) return undefined;
    const label = document.createElement("div");
    label.className = "lead-date-field";
    label.textContent = "Next follow-up date (optional)";
    const mount = document.createElement("div");
    label.append(mount);
    fields.insertBefore(label, fields.lastElementChild);
    const root = createRoot(mount);
    root.render(
      <AntDatePicker
        value={initialLeadDate}
        onChange={(nextFollowUp) =>
          setForm((current) => ({ ...current, nextFollowUp }))
        }
      />,
    );
    return () => {
      root.unmount();
      label.remove();
    };
  }, [dialog, initialLeadDate]);
  useEffect(() => {
    if (!followUpDialog || followUpDialog.mode === "delete") return undefined;
    const mount = document.querySelector(".followup-form-modal .date-picker");
    if (!mount) return undefined;
    const nativeInput = mount.querySelector('input[type="date"]');
    if (nativeInput) nativeInput.style.display = "none";
    const host = document.createElement("span");
    host.className = "antd-date-mount";
    mount.append(host);
    const fieldLabel = mount.closest("label");
    function preventLabelDateOpen(event) {
      if (fieldLabel && !host.contains(event.target)) event.preventDefault();
    }
    fieldLabel?.addEventListener("click", preventLabelDateOpen, true);
    const root = createRoot(host);
    root.render(
      <AntDatePicker
        value={followUpForm.date}
        onChange={(date) =>
          setFollowUpForm((current) => ({ ...current, date }))
        }
        required
      />,
    );
    const fields = mount.closest(".modal-fields");
    const nextDateField = document.createElement("div");
    nextDateField.className = "followup-next-date-field";
    const nextDateLabel = document.createElement("span");
    nextDateLabel.textContent = "Next follow-up date";
    const nextDateHost = document.createElement("span");
    nextDateHost.className = "antd-date-mount";
    const nextDateHint = document.createElement("small");
    nextDateHint.textContent = "Choose the date for the next planned action.";
    nextDateField.append(nextDateLabel, nextDateHost, nextDateHint);
    fields?.insertBefore(nextDateField, fields.querySelector(".full-field"));
    const nextDateRoot = createRoot(nextDateHost);
    nextDateRoot.render(
      <AntDatePicker
        value={followUpForm.nextDate}
        onChange={(nextDate) =>
          setFollowUpForm((current) => ({ ...current, nextDate }))
        }
      />,
    );
    return () => {
      fieldLabel?.removeEventListener("click", preventLabelDateOpen, true);
      root.unmount();
      nextDateRoot.unmount();
      host.remove();
      nextDateField.remove();
      if (nativeInput) nativeInput.style.display = "";
    };
  }, [followUpDialog, followUpForm.date, followUpForm.nextDate]);
  useEffect(
    () => () => {
      speechRecognitionRef.current?.abort();
    },
    [],
  );

  function stopVoiceTyping() {
    const recognition = speechRecognitionRef.current;
    if (recognition) recognition.stop();
  }

  function closeFollowUpEditor() {
    speechRecognitionRef.current?.abort();
    setFollowUpDialog(null);
  }

  function toggleVoiceTyping() {
    if (isVoiceTyping) {
      stopVoiceTyping();
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error(
        "Voice typing is not supported in this browser. Please use Chrome or Edge.",
      );
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-IN";
    voiceBaseDescriptionRef.current = followUpForm.description.trim();
    speechRecognitionRef.current = recognition;

    recognition.onstart = () => setIsVoiceTyping(true);
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const base = voiceBaseDescriptionRef.current;
      setFollowUpForm((current) => ({
        ...current,
        description: [base, transcript].filter(Boolean).join(" "),
      }));
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      const message =
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone permission is required for voice typing."
          : event.error === "no-speech"
            ? "No speech was detected. Please try again."
            : "Voice typing stopped unexpectedly. Please try again.";
      toast.error(message);
    };
    recognition.onend = () => {
      speechRecognitionRef.current = null;
      setIsVoiceTyping(false);
    };

    try {
      recognition.start();
    } catch {
      speechRecognitionRef.current = null;
      setIsVoiceTyping(false);
      toast.error("Unable to start voice typing. Please try again.");
    }
  }

  function openCreate() {
    setForm({
      company: "",
      gstNumber: "",
      address1: "", address2: "", area: "", city: "", state: "",
      website: "",
      customerType: "", segment: "", companyPersons: [{ ...emptyCompanyPerson }], leadSource: "",
      assignedTo: currentUser.id,
      stage: "New",
      nextFollowUp: "",
    });
    setDialog({ mode: "create" });
  }
  function openEdit(lead) {
    const companyPersons = normalizeCompanyPersons(lead.companyPersons);
    setForm({
      company: lead.company === "N/A" ? "" : lead.company,
      gstNumber: lead.gstNumber || "",
      address1: lead.address1 || "", address2: lead.address2 || "", area: lead.area || "", city: lead.city || "", state: lead.state || "",
      website: lead.website || "",
      customerType: lead.customerType || "", segment: lead.segment || "", companyPersons: companyPersons.length ? companyPersons : [{ ...emptyCompanyPerson }], leadSource: lead.leadSource || lead.source || "",
      assignedTo: lead.assignedTo,
      stage: lead.stage || lead.status || "New",
      nextFollowUp: lead.nextFollowUp ? lead.nextFollowUp.slice(0, 10) : "",
    });
    setDialog({ mode: "edit", lead });
  }
  async function updateInline(lead, changes) {
    try {
      const result = await api.updateLead(token, lead._id, {
        company: lead.company === "N/A" ? "" : lead.company,
        gstNumber: lead.gstNumber || "",
        address1: lead.address1 || "", address2: lead.address2 || "", area: lead.area || "", city: lead.city || "", state: lead.state || "",
        website: lead.website || "",
        customerType: lead.customerType || "Individual", segment: lead.segment || "SMB", companyPersons: lead.companyPersons || [],
        assignedTo: lead.assignedTo,
        leadSource: lead.leadSource || lead.source,
        stage: lead.stage || lead.status,
        nextFollowUp: lead.nextFollowUp ? lead.nextFollowUp.slice(0, 10) : "",
        ...changes,
      });
      commitLeads(
        leads.map((item) =>
          item._id === result.lead._id ? result.lead : item,
        ),
      );
      setStatus("All");
      toast.success(result.salesOrderCreated ? "Lead updated and sales order created." : "Lead updated.");
    } catch (error) {
      toast.error(error.message);
    }
  }
  async function submitLead(event) {
    event.preventDefault();
    if (!form.companyPersons.length || form.companyPersons.some((person) => !person.number.trim())) return toast.error("Enter a phone number for each person.");
    if (leadSavingRef.current) return;
    leadSavingRef.current = true;
    setSavingLead(true);
    try {
      const mode = dialog.mode;
      const payload = { ...form, companyPersons: normalizeCompanyPersons(form.companyPersons) };
      const result =
        mode === "create"
          ? await api.createLead(token, payload)
          : await api.updateLead(token, dialog.lead._id, payload);
      commitLeads(
        mode === "create"
          ? [result.lead, ...leads]
          : leads.map((lead) =>
              lead._id === result.lead._id ? result.lead : lead,
            ),
      );
      setStatus("All");
      setSearch("");
      setDialog(null);
      toast.success(result.salesOrderCreated
        ? "Lead saved and sales order created."
        : mode === "create" ? "Lead added successfully." : "Lead updated successfully.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      leadSavingRef.current = false;
      setSavingLead(false);
    }
  }
  async function deleteLead(lead) {
    setDeleteDialog(lead);
  }
  async function confirmDeleteLead() {
    try {
      await api.deleteLead(token, deleteDialog._id);
      commitLeads(leads.filter((item) => item._id !== deleteDialog._id));
      setDeleteDialog(null);
      toast.success("Lead deleted successfully.");
    } catch (error) {
      toast.error(error.message);
    }
  }
  function openFollowupCreate(lead) {
    stopVoiceTyping();
    setFollowUpForm({
      date: dayjs().format("YYYY-MM-DD"),
      description: "",
      nextDate: "",
    });
    setFollowUpDialog({ mode: "create", lead });
  }
  function openFollowupEdit(lead, item) {
    stopVoiceTyping();
    setFollowUpForm({
      date: item.date ? item.date.slice(0, 10) : dayjs().format("YYYY-MM-DD"),
      description: item.description || "",
      nextDate: item.nextDate ? item.nextDate.slice(0, 10) : "",
    });
    setFollowUpDialog({ mode: "edit", lead, item });
  }
  async function submitFollowup(event) {
    event.preventDefault();
    stopVoiceTyping();
    if (followUpSavingRef.current) return;
    followUpSavingRef.current = true;
    setSavingFollowUp(true);
    try {
      const mode = followUpDialog.mode;
      const result =
        mode === "create"
          ? await api.createFollowUp(
              token,
              followUpDialog.lead._id,
              followUpForm,
            )
          : await api.updateFollowUp(
              token,
              followUpDialog.lead._id,
              followUpDialog.item._id,
              followUpForm,
            );
      commitLeads(
        leads.map((lead) =>
          lead._id === result.lead._id ? result.lead : lead,
        ),
      );
      setDialog({ mode: "followups", lead: result.lead });
      setFollowUpDialog(null);
      toast.success(
        mode === "create" ? "Follow-up added." : "Follow-up updated.",
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      followUpSavingRef.current = false;
      setSavingFollowUp(false);
    }
  }
  async function deleteFollowup() {
    try {
      const result = await api.deleteFollowUp(
        token,
        followUpDialog.lead._id,
        followUpDialog.item._id,
      );
      commitLeads(
        leads.map((lead) =>
          lead._id === result.lead._id ? result.lead : lead,
        ),
      );
      setDialog({ mode: "followups", lead: result.lead });
      setFollowUpDialog(null);
      toast.success("Follow-up deleted.");
    } catch (error) {
      toast.error(error.message);
    }
  }
  const details = dialog?.mode === "details" ? dialog.lead : null;
  const followUps = [...(dialog?.lead?.followUps || [])].sort((a, b) => {
    const dateDifference = new Date(b.date || 0) - new Date(a.date || 0);
    return dateDifference || String(b._id || '').localeCompare(String(a._id || ''));
  });
  async function sendFollowUpOnWhatsApp(lead, item) {
    if (!item._id || sendingFollowUp) return;
    setSendingFollowUp(item._id);
    try {
      await api.sendFollowUpWhatsApp(token, lead._id, item._id, item.description);
      toast.success("Follow-up message sent on WhatsApp.");
    } catch (error) { toast.error(error.message); }
    finally { setSendingFollowUp(null); }
  }
  return (
    <div className="crm-content-inner leads-page">
      <div className="section-heading">
        <div>
          <h1>Leads</h1>
          <p>Click a company name to view its details and people.</p>
        </div>
        {canCreate && <button className="primary-action" type="button" onClick={openCreate}>
          <Plus size={17} />
          Add lead
        </button>}
      </div>
      <div className="lead-toolbar">
        <div className="lead-status-tabs">
          {["All", "New", "Quotation", "Followup", "Performa-Invoice", "Done", "Lost"].map(
            (item) => (
              <button
                className={status === item ? "active" : ""}
                type="button"
                key={item}
                onClick={() => {
                  setStatus(item);
                  setPage(1);
                }}
              >
                {item}
              </button>
            ),
          )}
        </div>
        <label className="user-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search leads"
          />
        </label>
        <label className="lead-date-filter">
          <span>Date</span>
          <Select
            className="antd-crm-select lead-date-select"
            value={dateRange}
            showSearch
            optionFilterProp="label"
            onChange={(value) => {
              setDateRange(value);
              setPage(1);
            }}
            options={[{ value: "month", label: "Current month" }, { value: "lastMonth", label: "Last month" }, { value: "lastYear", label: "Last year" }, { value: "today", label: "Today" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "all", label: "All time" }]}
          />
        </label>
      </div>
      <div className="leads-table-wrap" ref={tableWrapRef}>
        <span className="loading-sr-only" role="status">{searching && page === 1 ? 'Loading leads' : ''}</span>
        <table className="leads-table">
          <thead>
            <tr>
              <th className="table-select-heading" scope="col"><span className="loading-sr-only">Select</span></th>
              <th scope="col">S.No.</th>
              <th>Company</th>
              <th>City</th>
              <th className="table-lead-date-heading">Lead date</th>
              <th>Contact</th>
              <th>Source</th>
              <th>Stage</th>
              <th>Assigned to</th>
              <th>Follow-up</th>
              <th className="actions-heading">Actions</th>
            </tr>
          </thead>
          <tbody>
            {searching && page === 1 ? <TableSkeletonRows columns={11} /> : filteredLeads.length ? (
              filteredLeads.map((lead, index) => (
                <tr
                  key={lead._id}
                  data-lead-id={lead._id}
                  data-record-id={lead._id}
                  onClick={() => setDialog({ mode: "details", lead })}
                >
                  <td className="table-select-cell" onClick={(event) => event.stopPropagation()}><input className="table-lead-checkbox" type="checkbox" title="Select lead" aria-label={`Select ${lead.company || "lead"}`} checked={selectedLeadIds.includes(lead._id)} onChange={(event) => setSelectedLeadIds((current) => event.target.checked ? [...new Set([...current, lead._id])] : current.filter((id) => id !== lead._id))} /></td>
                  <td>{index + 1}</td>
                  <td>
                    <button
                      className="lead-name-button"
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setDialog({ mode: "details", lead });
                      }}
                    >
                      <span>{(lead.company || "?").slice(0, 1).toUpperCase()}</span>
                      <span className="lead-company-summary">
                        <strong>{lead.company && lead.company !== "N/A" ? lead.company : "No company"}</strong>
                        <small>{lead.companyPersons?.length || 0} {lead.companyPersons?.length === 1 ? "person" : "people"}</small>
                      </span>
                    </button>
                  </td>
                  <td>{lead.city || "N/A"}</td>
                  <td className="table-lead-date-cell">{formatLeadDate(lead.nextFollowUp || lead.createdAt)}</td>
                  <td>
                    <div className="lead-contact">
                      <span>{lead.companyPersons?.[0]?.email || "No email"}</span>
                      <small>
                        <PhoneLink phone={lead.companyPersons?.[0]?.number} />
                      </small>
                    </div>
                  </td>
                  <td>{lead.leadSource || lead.source || "N/A"}</td>
                  <td>
                    <div onClick={(event) => event.stopPropagation()}>
                      <LeadDropdown
                        value={lead.status}
                        options={["New", "Quotation", "Followup", "Performa-Invoice", "Done", "Lost"]}
                        onChange={(nextStage) =>
                          updateInline(lead, { stage: nextStage, status: nextStage })
                        }
                        disabled={!canEdit}
                      />
                    </div>
                  </td>
                  <td>
                    <div onClick={(event) => event.stopPropagation()}>
                      <AssigneeDropdown
                        users={assignableUsers}
                        value={lead.assignedTo}
                        disabled={!isAdmin}
                        onChange={(assignedTo) =>
                          updateInline(lead, { assignedTo })
                        }
                      />
                    </div>
                  </td>
                  <td>
                    <button
                      className="followup-link"
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setDialog({ mode: "followups", lead });
                      }}
                    >
                      {lead.followUps?.length || 0}{" "}
                      record
                      {lead.followUps?.length === 1
                        ? ""
                        : "s"}
                    </button>
                  </td>
                  <td>
                    <div
                      className="table-actions"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {canCreateQuotation && <button
                        className="icon-action quotation"
                        type="button"
                        title="Create quotation for this lead"
                        onClick={() => navigate(`/quotations?leadId=${lead._id}&create=1`)}
                      >
                        <FilePlus2 size={16} />
                      </button>}
                      {canEdit && <button
                        className="icon-action edit"
                        type="button"
                        title="Edit lead"
                        onClick={() => openEdit(lead)}
                      >
                        <Edit3 size={16} />
                      </button>}
                      {canDelete && <button
                        className="icon-action delete"
                        type="button"
                        title="Delete lead"
                        onClick={() => deleteLead(lead)}
                      >
                        <Trash2 size={16} />
                      </button>}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="empty-table" colSpan="11">
                  No leads match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div ref={loadMoreRef} className="infinite-scroll-status" aria-live="polite">{searching && page === 1 ? <span>Loading leads…</span> : searching && page > 1 ? <><LoaderCircle size={15} />Loading more leads…</> : <span>{filteredLeads.length} of {pagination.total} leads</span>}</div>
      </div>
      {dialog && ["create", "edit"].includes(dialog.mode) && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setDialog(null)
          }
        >
          <form className="user-modal lead-modal" onSubmit={submitLead}>
            <div className="modal-heading">
              <div>
                <span className="dashboard-kicker">Lead workspace</span>
                <h2>
                  {dialog.mode === "create"
                    ? "Add a new lead"
                    : "Edit lead details"}
                </h2>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="Close"
                onClick={() => setDialog(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-fields">
              <label>Company name<input className="lead-name-input" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} placeholder="Company name" /></label>
              <label>GST number (optional)<input value={form.gstNumber} maxLength={15} autoCapitalize="characters" onChange={(event) => setForm({ ...form, gstNumber: event.target.value.toUpperCase() })} placeholder="Enter GST number" /></label>
              <label>
                Address 1
                <input
                  
                  value={form.address1}
                  onChange={(event) =>
                    setForm({ ...form, address1: event.target.value })
                  }
                  placeholder="Address line 1"
                />
              </label>
              <label>Address 2<input value={form.address2} onChange={(event) => setForm({ ...form, address2: event.target.value })} placeholder="Address line 2" /></label>
              <label>Area<input value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} placeholder="Area" /></label>
              <label>State<LeadDropdown value={form.state} options={Object.keys(indiaLocations)} placeholder="Select state" showStatusIndicator={false} onChange={(state) => setForm({ ...form, state, city: "" })} /></label>
              <label>City<LeadDropdown value={form.city} options={form.state ? indiaLocations[form.state] || [] : []} placeholder={form.state ? "Select city" : "Select state first"} showStatusIndicator={false} disabled={!form.state} onChange={(city) => setForm({ ...form, city })} /></label>
              <label>
                Website
                <input type="url" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} placeholder="https://example.com" />
              </label>
              <label>
                Company Type
                <LeadDropdown value={form.customerType} options={optionsFor("customerType")} placeholder="Select company type" onChange={(customerType) => setForm({ ...form, customerType })} showStatusIndicator={false} manageLabel="Manage company types" onManage={isAdmin ? () => setOptionDialog("customerType") : undefined} />
              </label>
              <label>
                Segment
                <LeadDropdown value={form.segment} options={optionsFor("segment")} placeholder="Select segment" onChange={(segment) => setForm({ ...form, segment })} showStatusIndicator={false} manageLabel="Manage segments" onManage={isAdmin ? () => setOptionDialog("segment") : undefined} />
              </label>
              <div className="full-field company-persons-field">
                <div className="company-persons-heading"><strong>Person details</strong></div>
                {form.companyPersons.map((person, index) => <div className="company-person-row" key={person._id || index}><label>Name (optional)<input maxLength={100} value={person.name} onChange={(event) => updateCompanyPerson(index, { name: event.target.value })} placeholder="Person name" /></label><label>Role (optional)<input maxLength={100} value={person.role} onChange={(event) => updateCompanyPerson(index, { role: event.target.value })} placeholder="Role" /></label><label>Phone number *<input type="tel" inputMode="tel" maxLength={30} required value={person.number} onChange={(event) => updateCompanyPerson(index, { number: event.target.value })} placeholder="Phone number" /></label><label>Email (optional)<input type="email" maxLength={160} value={person.email} onChange={(event) => updateCompanyPerson(index, { email: event.target.value })} placeholder="Email address" /></label>{form.companyPersons.length > 1 && <button className="icon-action delete" type="button" title="Remove person" aria-label={`Remove person ${index + 1}`} onClick={() => setForm((current) => ({ ...current, companyPersons: current.companyPersons.filter((_, personIndex) => personIndex !== index) }))}><Trash2 size={15} /></button>}</div>)}
              </div>
              <label>
                Lead Source
                <LeadDropdown value={form.leadSource} options={optionsFor("leadSource")} placeholder="Select lead source" onChange={(leadSource) => setForm({ ...form, leadSource })} showStatusIndicator={false} manageLabel="Manage lead sources" onManage={isAdmin ? () => setOptionDialog("leadSource") : undefined} />
              </label>
              <label>
                Assign to
                <AssigneeDropdown
                  users={assignableUsers}
                  value={form.assignedTo}
                  disabled={!isAdmin}
                  onChange={(assignedTo) => setForm({ ...form, assignedTo })}
                />
                {!isAdmin && (
                  <small className="field-hint">
                    Leads created by you stay assigned to your account.
                  </small>
                )}
              </label>
              <label>
                Stage
                <LeadDropdown
                  value={form.stage}
                  options={["New", "Quotation", "Followup", "Performa-Invoice", "Done", "Lost"]}
                  onChange={(stage) => setForm({ ...form, stage })}
                />
              </label>
            </div>
            <div className="modal-footer">
              <button
                className="secondary-action"
                type="button"
                onClick={() => setDialog(null)}
              >
                Cancel
              </button>
              <LoadingButton loading={savingLead} loadingText={dialog.mode === "create" ? "Creating lead…" : "Saving changes…"}>
                {dialog.mode === "create" ? "Create lead" : "Save changes"}
              </LoadingButton>
            </div>
          </form>
        </div>
      )}
      {deleteDialog && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDeleteDialog(null)}>
          <div className="confirm-modal">
            <div className="confirm-icon"><Trash2 size={20} /></div>
            <h2>Delete this lead?</h2>
            <p>This will permanently remove <strong>{deleteDialog.company || "this lead"}</strong> and all its details.</p>
            <div className="modal-footer"><button className="secondary-action" type="button" onClick={() => setDeleteDialog(null)}>Cancel</button><button className="danger-action" type="button" onClick={confirmDeleteLead}>Delete lead</button></div>
          </div>
        </div>
      )}
      {optionDialog && isAdmin && (
        <LeadOptionManager
          type={optionDialog}
          label={optionDialog === "customerType" ? "Company type" : optionDialog === "leadSource" ? "Lead source" : "Segment"}
          options={leadOptions.filter((option) => option.type === optionDialog)}
          token={token}
          onClose={() => setOptionDialog(null)}
          onChanged={(nextOptions) => {
            updateOptionList(nextOptions);
          }}
        />
      )}
      {dialog?.mode === "details" && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setDialog(null)
          }
        >
          <div className="lead-details-modal">
            <div className="modal-heading">
              <div>
                <span className="dashboard-kicker">Lead details</span>
                <h2>{details.company || "Unnamed company"}</h2>
                <p>{details.companyPersons?.length || 0} {details.companyPersons?.length === 1 ? "person" : "people"}</p>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="Close"
                onClick={() => setDialog(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="lead-detail-grid">
              <div><span>GST number</span><strong>{details.gstNumber || "Not provided"}</strong></div>
              <div><span>Address 1</span><strong>{details.address1 || "No address"}</strong></div>
              <div><span>Address 2</span><strong>{details.address2 || "Not provided"}</strong></div>
              <div><span>Area</span><strong>{details.area || "Not provided"}</strong></div>
              <div><span>City</span><strong>{details.city || "Not provided"}</strong></div>
              <div><span>State</span><strong>{details.state || "Not provided"}</strong></div>
              <div>
                <span>Company type</span>
                <strong>{details.customerType || "Not provided"}</strong>
              </div>
              <div>
                <span>Segment</span>
                <strong>{details.segment || "Not provided"}</strong>
              </div>
              <div>
                <span>Website</span>
                <strong>{details.website || "Not provided"}</strong>
              </div>
              <div>
                <span>Lead source</span>
                <strong>{details.leadSource || details.source || "Not provided"}</strong>
              </div>
              <div>
                <span>Stage</span>
                <strong>{details.stage || details.status}</strong>
              </div>
              <div>
                <span>Assigned to</span>
                <strong>{details.assignedName}</strong>
              </div>
            </div>
            <div className="lead-detail-company-persons company-person-details">
              <span>People</span>
              {details.companyPersons?.length ? details.companyPersons.map((person, index) => { const personDetails = [person.role || person.designation, person.number || person.contactNumber, person.email].filter(Boolean); return <div className="company-person-detail" key={person._id || index}><strong>{person.name || `Person ${index + 1}`}</strong>{personDetails.length > 0 && <small>{personDetails.join(" · ")}</small>}</div>; }) : <p>No persons added.</p>}
            </div>
            <div className="modal-footer">
              <button
                className="secondary-action"
                type="button"
                onClick={() => setDialog(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {dialog?.mode === "followups" && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setDialog(null)
          }
        >
          <div className="followup-modal">
            <div className="modal-heading">
              <div>
                <span className="dashboard-kicker">Activity timeline</span>
                <h2>Follow-up history</h2>
                <p>{dialog.lead.company || "Unnamed company"}</p>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="Close"
                onClick={() => setDialog(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="followup-list">
              {followUps.map((item, index) => (
                <article className="followup-item" key={item._id || index}>
                  <span className="followup-dot" />
                  <div>
                    <strong>
                      {item.date ? formatDisplayDate(item.date) : "No date"}
                    </strong>
                    <p>{item.description || "No description"}</p>
                    <small>
                      Next follow-up:{" "}
                      {item.nextDate
                        ? formatDisplayDate(item.nextDate)
                        : "Not scheduled"}
                    </small>
                  </div>
                  <div className="followup-actions">
                    {dialog.lead.whatsappIdentity && <button className="followup-send-whatsapp" type="button" title="Send this follow-up on WhatsApp" aria-label="Send this follow-up on WhatsApp" disabled={Boolean(sendingFollowUp)} onClick={() => sendFollowUpOnWhatsApp(dialog.lead, item)}>{sendingFollowUp === item._id ? "Sending…" : "Send"}</button>}
                    <button
                      className="icon-action edit"
                      type="button"
                      title="Edit follow-up"
                      onClick={() => openFollowupEdit(dialog.lead, item)}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      className="icon-action delete"
                      type="button"
                      title="Delete follow-up"
                      onClick={() =>
                        setFollowUpDialog({
                          mode: "delete",
                          lead: dialog.lead,
                          item,
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {!followUps.length && (
              <p className="followup-empty">
                No follow-up activity has been added yet.
              </p>
            )}
            <div className="modal-footer">
              <button
                className="secondary-action"
                type="button"
                onClick={() => openFollowupCreate(dialog.lead)}
              >
                <Plus size={15} />
                Add follow-up
              </button>
              <button
                className="secondary-action"
                type="button"
                onClick={() => setDialog(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {followUpDialog?.mode !== "delete" && followUpDialog && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) =>
            event.target === event.currentTarget && closeFollowUpEditor()
          }
        >
          <form
            className="user-modal followup-form-modal"
            onSubmit={submitFollowup}
          >
            <div className="modal-heading">
              <div>
                <span className="dashboard-kicker">Activity update</span>
                <h2>
                  {followUpDialog.mode === "create"
                    ? "Add follow-up"
                    : "Edit follow-up"}
                </h2>
              </div>
              <button
                className="modal-close"
                type="button"
                onClick={closeFollowUpEditor}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-fields">
              <label>
                Activity date
                <div className="date-picker">
                  <input
                    required
                    type="date"
                    value={followUpForm.date}
                    onChange={(event) =>
                      setFollowUpForm({
                        ...followUpForm,
                        date: event.target.value,
                      })
                    }
                  />
                </div>
              </label>
              <label className="full-field">
                <span className="followup-description-heading">
                  <span>Description</span>
                  <button
                    className={`voice-typing-button${isVoiceTyping ? " active" : ""}`}
                    type="button"
                    aria-pressed={isVoiceTyping}
                    onClick={toggleVoiceTyping}
                  >
                    {isVoiceTyping ? <MicOff size={15} /> : <Mic size={15} />}
                    {isVoiceTyping ? "Stop voice" : "Voice type"}
                  </button>
                </span>
                <textarea
                  required
                  value={followUpForm.description}
                  onChange={(event) =>
                    setFollowUpForm({
                      ...followUpForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Describe the call, meeting, or next action"
                  rows="4"
                />
                <small className={`voice-typing-hint${isVoiceTyping ? " active" : ""}`}>
                  {isVoiceTyping
                    ? "Listening... Speak clearly; your words will appear here."
                    : "Use your microphone to dictate the follow-up description."}
                </small>
              </label>
            </div>
            <div className="modal-footer">
              <button
                className="secondary-action"
                type="button"
                onClick={closeFollowUpEditor}
              >
                Cancel
              </button>
              <LoadingButton loading={savingFollowUp} loadingText="Saving follow-up…">
                Save follow-up
              </LoadingButton>
            </div>
          </form>
        </div>
      )}
      {followUpDialog?.mode === "delete" && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setFollowUpDialog(null)
          }
        >
          <div className="confirm-modal">
            <div className="confirm-icon">
              <Trash2 size={20} />
            </div>
            <h2>Delete follow-up?</h2>
            <p>This activity will be permanently removed.</p>
            <div className="modal-footer">
              <button
                className="secondary-action"
                type="button"
                onClick={() => setFollowUpDialog(null)}
              >
                Cancel
              </button>
              <button
                className="danger-action"
                type="button"
                onClick={deleteFollowup}
              >
                Delete follow-up
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default LeadsPanel;
