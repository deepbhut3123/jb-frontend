import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Clock3, MessageCircle, Play, RefreshCw, Save, Send, ShieldAlert } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, getSession } from '../../../services/api.js';
import { can } from '../../../utils/permissions.js';
import LoadingButton from '../../../components/LoadingButton.jsx';
import TableSkeletonRows from '../../../components/TableSkeletonRows.jsx';

const stageNames = ['First follow-up', 'Second follow-up', 'Third follow-up'];
const placeholders = '{contact}, {company}, {quotationNumber}';
const dateTime = (value) => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

export default function FollowUpManagement({ token, embedded = false }) {
  const canEdit = can(getSession()?.user, 'followups.edit');
  const [form, setForm] = useState(null);
  const [activity, setActivity] = useState([]);
  const [counts, setCounts] = useState({});
  const [connection, setConnection] = useState({ status: 'disconnected' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [dirty, setDirty] = useState(false);

  async function refresh(keepDraft = false) {
    const result = await api.followUpManagement(token);
    if (!keepDraft) { setForm(result.settings); setDirty(false); }
    setActivity(result.deliveries || []);
    setCounts(result.counts || {});
    setConnection(result.connection || { status: 'disconnected' });
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    api.followUpManagement(token).then((result) => {
      if (!active) return;
      setForm(result.settings); setActivity(result.deliveries || []); setCounts(result.counts || {});
      setConnection(result.connection || { status: 'disconnected' }); setLoading(false);
    }).catch((error) => { if (active) { toast.error(error.message); setLoading(false); } });
    return () => { active = false; };
  }, [token]);

  function updateStage(index, field, value) {
    setForm((current) => ({ ...current, stages: current.stages.map((stage, stageIndex) => stageIndex === index ? { ...stage, [field]: value } : stage) }));
    setDirty(true);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const result = await api.saveFollowUpManagement(token, { enabled: form.enabled, stages: form.stages });
      setForm(result.settings); setDirty(false); toast.success('Follow-up schedule saved.');
    } catch (error) { toast.error(error.message); }
    finally { setSaving(false); }
  }

  async function runDue() {
    setRunning(true);
    try { await api.runFollowUpBatch(token); await refresh(dirty); toast.success('Due follow-ups checked.'); }
    catch (error) { toast.error(error.message); }
    finally { setRunning(false); }
  }

  const connected = connection.status === 'connected';
  return <div className={`crm-content-inner followup-management-page${embedded ? ' followup-management-embedded' : ''}`}>
    <div className="section-heading followup-management-heading"><div><span className="dashboard-kicker">QUOTATION AUTOMATION</span>{embedded ? <h2>Follow-up schedule</h2> : <h1>Follow-up management</h1>}<p>Set when each WhatsApp message should be sent after a quotation is marked Sent.</p></div><div className="followup-management-heading-actions"><span className={`followup-connection${connected ? ' connected' : ''}`}><span />WhatsApp {connected ? 'connected' : 'disconnected'}</span><button className="secondary-action" type="button" onClick={() => refresh(dirty).catch((error) => toast.error(error.message))}><RefreshCw size={16} />Refresh</button></div></div>
    {loading ? <div className="followup-panel" role="status" aria-label="Loading follow-up activity"><p>Loading follow-up settings…</p><div className="followup-activity-table-wrap"><table className="followup-activity-table"><thead><tr><th>Quotation</th><th>Stage</th><th>Phone</th><th>Due (IST)</th><th>Status</th><th>Details</th></tr></thead><tbody><TableSkeletonRows columns={6} /></tbody></table></div></div> : !form ? <div className="followup-panel"><p>Follow-up settings could not be loaded.</p><button className="secondary-action" type="button" onClick={() => refresh().catch((error) => toast.error(error.message))}>Try again</button></div> : <>
      <div className="followup-management-summary" aria-label="Follow-up delivery totals">
        <div><span className="followup-summary-icon"><CalendarClock size={20} /></span><span className="followup-summary-copy"><span>Scheduled</span><strong>{counts.pending || 0}</strong></span></div>
        <div><span className="followup-summary-icon"><Send size={20} /></span><span className="followup-summary-copy"><span>Sent</span><strong>{counts.sent || 0}</strong></span></div>
        <div><span className="followup-summary-icon"><ShieldAlert size={20} /></span><span className="followup-summary-copy"><span>Failed</span><strong>{counts.failed || 0}</strong></span></div>
        <div><span className="followup-summary-icon"><CheckCircle2 size={20} /></span><span className="followup-summary-copy"><span>Skipped</span><strong>{counts.skipped || 0}</strong></span></div>
      </div>
      <form onSubmit={save} className="followup-panel followup-settings-form">
        <div className="followup-panel-heading"><div><h2>Automatic WhatsApp follow-ups</h2><p>Messages go to the phone saved on the quotation. Times use India Standard Time. Up to 10 due messages send per minute.</p></div><label className="followup-enable"><input type="checkbox" checked={Boolean(form.enabled)} disabled={!canEdit || saving} onChange={(event) => { setForm({ ...form, enabled: event.target.checked }); setDirty(true); }} /><span>{form.enabled ? 'Automation on' : 'Automation off'}</span></label></div>
        <div className="followup-stage-grid">{form.stages.map((stage, index) => <section className="followup-stage-card" key={index}><div className="followup-stage-heading"><span className="followup-stage-number">0{index + 1}</span><div><h3>{stageNames[index]}</h3><small>After the quotation is sent</small></div><label className="followup-stage-switch"><input type="checkbox" checked={Boolean(stage.enabled)} disabled={!canEdit || saving} onChange={(event) => updateStage(index, 'enabled', event.target.checked)} /><span>{stage.enabled ? 'On' : 'Off'}</span></label></div><div className="followup-stage-timing"><label>Days after sent<input type="number" min="0" max="365" required value={stage.daysAfter} disabled={!canEdit || saving} onChange={(event) => updateStage(index, 'daysAfter', event.target.value)} /></label><label>Send at (IST)<input type="time" required value={stage.time} disabled={!canEdit || saving} onChange={(event) => updateStage(index, 'time', event.target.value)} /></label></div><label className="followup-message-label">WhatsApp message<textarea rows={6} maxLength={2000} required={stage.enabled} value={stage.message || ''} disabled={!canEdit || saving} onChange={(event) => updateStage(index, 'message', event.target.value)} placeholder={`Hello {contact}, following up on quotation {quotationNumber} for {company}.`} /><small>Use {placeholders} to personalise the message.</small></label></section>)}</div>
        <div className="followup-settings-footer"><div><Clock3 size={16} /><span>Only quotations marked Sent after automation is enabled enter this schedule. Accepted and rejected quotations stop receiving messages.</span></div>{canEdit && <LoadingButton loading={saving} loadingText="Saving…" disabled={!dirty}><Save size={16} />Save schedule</LoadingButton>}</div>
      </form>
      <section className="followup-panel followup-activity"><div className="followup-panel-heading"><div><h2>Delivery activity</h2><p>Recent scheduled messages and their results.</p></div>{canEdit && <button className="secondary-action" type="button" disabled={!form.enabled || !connected || running || dirty} onClick={runDue}><Play size={15} />{running ? 'Checking…' : 'Check due now'}</button>}</div>{activity.length ? <div className="followup-activity-table-wrap"><table className="followup-activity-table"><thead><tr><th>Quotation</th><th>Stage</th><th>Phone</th><th>Due (IST)</th><th>Status</th><th>Details</th></tr></thead><tbody>{activity.map((item) => <tr key={item._id}><td>{item.quotation?.company || 'Deleted quotation'}</td><td>{stageNames[item.stage - 1]}</td><td>{item.quotation?.phone || '—'}</td><td>{dateTime(item.dueAt)}</td><td><span className={`followup-status ${item.status}`}>{item.status}</span></td><td>{item.error || (item.sentAt ? `Sent ${dateTime(item.sentAt)}` : '—')}</td></tr>)}</tbody></table></div> : <p className="followup-empty"><MessageCircle size={18} />No messages have been scheduled yet.</p>}</section>
    </>}
  </div>;
}
