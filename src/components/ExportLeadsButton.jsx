import { DatePicker } from 'antd';
import dayjs from 'dayjs';
import { CalendarClock, Download, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { api, getSession } from '../services/api.js';
import LoadingButton from './LoadingButton.jsx';

function csvValue(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function ExportLeadsButton({ section = 'leads', selectedLeadIds = [], setSelectedLeadIds }) {
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkForm, setBulkForm] = useState({ date: '', nextDate: '', description: '' });
  const bulkSavingRef = useRef(false);

  function updateSelection(updater) {
    setSelectedLeadIds(updater);
  }

  async function exportLeads() {
    try {
      const { token } = getSession();
      const response = await api.leads(token);
      const leads = (response.leads || []).filter((lead) => selectedLeadIds.includes(lead._id));
      if (!leads.length) {
        toast.error('Select at least one lead to export.');
        return;
      }
      const headers = ['Company', 'People', 'Roles', 'Emails', 'Numbers', 'Source', 'Status', 'Priority', 'Assigned to', 'Follow-up records'];
      const rows = leads.map((lead) => {
        const people = lead.companyPersons || [];
        return [lead.company, people.map((person) => person.name).filter(Boolean).join('; '), people.map((person) => person.role).filter(Boolean).join('; '), people.map((person) => person.email).filter(Boolean).join('; '), people.map((person) => person.number).filter(Boolean).join('; '), lead.source, lead.status, lead.priority || 'Medium', lead.assignedName, lead.followUps?.length || (lead.nextFollowUp ? 1 : 0)];
      });
      const csv = [headers, ...rows].map((row) => row.map(csvValue).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `jb-leads-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`${rows.length} lead${rows.length === 1 ? '' : 's'} exported.`);
    } catch (error) {
      toast.error(error.message);
    }
  }

  function openBulkFollowUp() {
    if (!selectedLeadIds.length) {
      toast.error('Select at least one lead first.');
      return;
    }
    setBulkForm({ date: dayjs().format('YYYY-MM-DD'), nextDate: '', description: '' });
    setBulkDialogOpen(true);
  }

  async function saveBulkFollowUp(event) {
    event.preventDefault();
    const description = bulkForm.description.trim();
    if (!bulkForm.date || !bulkForm.nextDate || !description) {
      toast.error('Activity date, next follow-up date, and description are required.');
      return;
    }
    if (dayjs(bulkForm.nextDate).isBefore(dayjs(bulkForm.date), 'day')) {
      toast.error('Next follow-up date cannot be before the activity date.');
      return;
    }
    if (bulkSavingRef.current) return;
    bulkSavingRef.current = true;
    setBulkSaving(true);
    try {
      const { token } = getSession();
      const selectedIds = [...selectedLeadIds];
      const results = await Promise.allSettled(
        selectedIds.map((leadId) => api.createFollowUp(token, leadId, { ...bulkForm, description })),
      );
      const successfulCount = results.filter((result) => result.status === 'fulfilled').length;
      const failedCount = results.length - successfulCount;
      if (!successfulCount) {
        const firstError = results.find((result) => result.status === 'rejected');
        throw firstError?.reason || new Error('Unable to add the bulk follow-up.');
      }

      const response = await api.leads(token);
      const refreshedLeads = response.leads || [];
      updateSelection([]);
      setBulkDialogOpen(false);
      window.dispatchEvent(new CustomEvent('jb:leads-refreshed', { detail: { leads: refreshedLeads } }));
      if (failedCount) {
        toast.warning(`Follow-up added to ${successfulCount} leads; ${failedCount} failed.`);
      } else {
        toast.success(`Follow-up added to ${successfulCount} selected lead${successfulCount === 1 ? '' : 's'}.`);
      }
    } catch (error) {
      toast.error(error.message || 'Unable to add the bulk follow-up.');
    } finally {
      bulkSavingRef.current = false;
      setBulkSaving(false);
    }
  }

  if (section !== 'leads') return null;
  return (
    <>
      <div className="lead-selection-actions">
        <button className="bulk-followup-action" type="button" disabled={!selectedLeadIds.length} onClick={openBulkFollowUp}>
          <CalendarClock size={16} />
          Bulk follow-up
        </button>
        <button className="standalone-export" type="button" disabled={!selectedLeadIds.length} onClick={exportLeads}>
          <Download size={16} />
          Export Excel
        </button>
      </div>

      {bulkDialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !bulkSaving && setBulkDialogOpen(false)}>
          <form className="user-modal bulk-followup-modal" onSubmit={saveBulkFollowUp}>
            <div className="modal-heading">
              <div>
                <span className="dashboard-kicker">Bulk activity</span>
                <h2>Set follow-up</h2>
                <p>{selectedLeadIds.length} selected lead{selectedLeadIds.length === 1 ? '' : 's'}</p>
              </div>
              <button className="modal-close" type="button" aria-label="Close" disabled={bulkSaving} onClick={() => setBulkDialogOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="bulk-followup-fields">
              <label>
                <span>Activity date</span>
                <DatePicker
                  className="antd-crm-date"
                  value={bulkForm.date ? dayjs(bulkForm.date) : null}
                  format="DD/MM/YYYY"
                  onChange={(date) => setBulkForm((current) => ({ ...current, date: date ? date.format('YYYY-MM-DD') : '' }))}
                />
              </label>
              <label>
                <span>Next follow-up date</span>
                <DatePicker
                  className="antd-crm-date"
                  value={bulkForm.nextDate ? dayjs(bulkForm.nextDate) : null}
                  format="DD/MM/YYYY"
                  disabledDate={(date) => bulkForm.date ? date.isBefore(dayjs(bulkForm.date), 'day') : false}
                  onChange={(date) => setBulkForm((current) => ({ ...current, nextDate: date ? date.format('YYYY-MM-DD') : '' }))}
                />
              </label>
              <label className="bulk-description-field">
                <span>Description</span>
                <textarea
                  required
                  rows="4"
                  value={bulkForm.description}
                  onChange={(event) => setBulkForm((current) => ({ ...current, description: event.target.value }))}
                  placeholder="Describe the follow-up activity for all selected leads"
                />
              </label>
            </div>
            <div className="bulk-selection-note">
              <CalendarClock size={17} />
              This follow-up will be added separately to every selected lead.
            </div>
            <div className="modal-footer">
              <button className="secondary-action" type="button" disabled={bulkSaving} onClick={() => setBulkDialogOpen(false)}>Cancel</button>
              <LoadingButton loading={bulkSaving} loadingText="Saving follow-ups…">Save to {selectedLeadIds.length} leads</LoadingButton>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

export default ExportLeadsButton;
