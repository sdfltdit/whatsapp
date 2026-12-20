'use strict';

// Records: every form's submissions, read and managed through the records API (admin-api Worker).
// Loaded after admin.js, and uses its helpers: $, el, icon, toast, state, isAdmin, canSee, fmtDate.

const RECORDS_API = 'https://panel-api.sdfltd.com/v1';

const RESOURCES = {
  enquiries: {
    section: 'enquiries', title: 'Website enquiries', ref: 'reference_id', date: 'submitted_at',
    lead: 'Every enquiry from the contact form and the assistant. Mark each one as you work on it, so the home page shows what is still waiting.',
    cols: [
      ['Reference', (r) => strong(r.reference_id)],
      ['Customer', (r) => two(r.name, r.company)],
      ['Country', (r) => r.country || '–'],
      ['Product', (r) => two(r.category, r.quantity ? `${r.quantity} pcs` : '')],
      ['Status', (r) => statusChip(r.status)],
      ['Received', (r) => fmtDay(r.submitted_at)],
    ],
  },
  ndas: {
    section: 'nda', title: 'NDAs', ref: 'reference_id', date: 'created_at',
    lead: 'Mutual NDAs issued from nda.sdfltd.com.',
    cols: [
      ['Reference', (r) => strong(r.reference_id)],
      ['Signed by', (r) => two(r.name, [r.title, r.company].filter(Boolean).join(', '))],
      ['Country', (r) => r.country || '–'],
      ['Status', (r) => statusChip(r.status)],
      ['Issued', (r) => fmtDay(r.created_at)],
    ],
  },
  agreements: {
    section: 'agreements', title: 'Agreements', ref: 'reference_id', date: 'submitted_at',
    lead: 'Agreements accepted on agreement.sdfltd.com.',
    cols: [
      ['Reference', (r) => strong(r.reference_id)],
      ['Accepted by', (r) => two(r.name, r.company)],
      ['Country', (r) => r.country || '–'],
      ['Received', (r) => fmtDay(r.submitted_at)],
    ],
  },
  visits: {
    section: 'meetings', title: 'Factory visits', ref: 'booking_id', date: 'created_at',
    lead: 'Visits booked on visit.sdfltd.com. Confirmations and reminders still go out from the visit system.',
    cols: [
      ['Reference', (r) => strong(r.booking_id)],
      ['Visitor', (r) => two(r.name, r.company)],
      ['Visit', (r) => two(r.visit_type, [r.formatted_date, r.formatted_time].filter(Boolean).join(' · '))],
      ['Status', (r) => statusChip(r.status)],
      ['Booked', (r) => fmtDay(r.created_at)],
    ],
  },
  visitor_docs: {
    section: 'meetings', title: 'Visitor documents', ref: 'visitor_doc_id', date: 'created_at',
    lead: 'Documents requested for a visit, such as visa invitation letters.',
    cols: [
      ['Reference', (r) => strong(r.visitor_doc_id)],
      ['Visitor', (r) => two(r.name, r.country)],
      ['For visit', (r) => r.booking_ref || '–'],
      ['Documents', (r) => r.document_types || '–'],
      ['Received', (r) => fmtDay(r.created_at)],
    ],
  },
  jobs: {
    section: 'jobs', title: 'Job applications', ref: 'career_id', date: 'created_at',
    lead: 'Applications from jobs.sdfltd.com. CVs went to the hiring inbox by email and are not stored here.',
    cols: [
      ['Reference', (r) => strong(r.career_id)],
      ['Applicant', (r) => two(r.name, r.country)],
      ['Role area', (r) => two(r.area, r.experience)],
      ['Status', (r) => statusChip(r.status)],
      ['Applied', (r) => fmtDay(r.created_at)],
    ],
  },
  complaints: {
    section: 'complaints', title: 'Complaints', ref: 'reference_id', date: 'created_at',
    lead: 'Complaints from buyers, suppliers and partners. Replies, CAPA and status changes stay on the complaint team page, so emails and deadlines keep working.',
    cols: [
      ['Reference', (r) => strong(r.reference_id)],
      ['From', (r) => two(r.name, r.company || r.role)],
      ['Topic', (r) => two(r.topic, r.severity)],
      ['Status', (r) => statusChip(r.status)],
      ['Received', (r) => fmtDay(r.created_at)],
    ],
  },
  suppliers: {
    section: 'suppliers', title: 'Suppliers', ref: 'supplier_ref', date: 'created_at',
    lead: 'Registrations from supplier.sdfltd.com.',
    cols: [
      ['Reference', (r) => strong(r.supplier_ref)],
      ['Company', (r) => two(r.company_name, r.contact_name)],
      ['Country', (r) => r.country || '–'],
      ['Supplies', (r) => shorten(r.supplies || r.products, 60)],
      ['Registered', (r) => fmtDay(r.created_at)],
    ],
  },
};

const LABELS = {
  reference_id: 'Reference', booking_id: 'Reference', career_id: 'Reference', visitor_doc_id: 'Reference', supplier_ref: 'Reference',
  legacy_reference: 'Old reference', submitted_at: 'Received', created_at: 'Received', updated_at: 'Last updated',
  cf_country: 'Network country', ip: 'IP address', ip_address: 'IP address', user_agent: 'Browser', referrer: 'Came from',
  risk_score: 'Risk score', risk_reasons: 'Risk notes', budget_usd: 'Budget (USD)', lead_label: 'Lead label', whatsapp: 'WhatsApp',
  whatsapp_country: 'WhatsApp country', design_ready: 'Design ready', order_timeline: 'Order timeline', cv_filename: 'CV file name',
  ai_score: 'AI score', avg_wpm: 'Typing speed (wpm)', paste_detected: 'Pasted text', tab_switches: 'Tab switches',
  time_in_field: 'Time in fields', backspace_count: 'Backspaces', staff_note: 'Staff note', archived_at: 'Archived',
  formatted_date: 'Visit date', formatted_time: 'Visit time', visit_type: 'Visit type', order_range: 'Order size',
  ics_sequence: 'Calendar version', visa_status: 'Visa letter status', customer_id: 'Customer ID', order_ref: 'Order reference',
  reopen_count: 'Times reopened', company_name: 'Company', contact_name: 'Contact', full_address: 'Address',
  has_profile_file: 'Company profile PDF', ip_is_proxy_or_vpn: 'VPN or proxy', ip_isp: 'Network provider',
};

// Shown in the detail but never as raw blobs.
const SKIP_DETAIL = new Set(['id', 'security', 'history', 'capa', 'files', 'visa_uploads', 'details', 'company_key']);

const rec = { name: null, offset: 0, total: 0, rows: [], current: null };

function recUrl(path) { return RECORDS_API + path; }

async function recApi(method, path, body, headers = {}) {
  const token = localStorage.getItem('sdf_session_token');
  let res;
  try {
    res = await fetch(recUrl(path), {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Could not reach the records service. Check your connection and try again.');
  }
  if (res.status === 401) { signOutHere(); throw new Error('signed out'); }
  if ((path.includes('/export') || path.endsWith('/file')) && res.ok) return res.blob();
  let data = {};
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function strong(text) { return el('span', { class: 'strong mono', text: text || '–' }); }
function two(a, b) { return el('span', {}, el('span', { class: 'block', text: a || '–' }), b ? el('span', { class: 'sub block', text: b }) : null); }
function shorten(text, n) { const s = String(text || '–'); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function fmtDay(value) {
  if (!value) return '–';
  const d = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(value) ? value.replace(' ', 'T') + 'Z' : value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' });
}

function statusTone(status) {
  const s = String(status || '').toLowerCase();
  if (['won', 'hired', 'issued', 'resolved', 'closed', 'confirmed', 'done', 'approved', 'offered'].includes(s)) return 'ok';
  if (['contacted', 'quoted', 'shortlisted', 'interview', 'investigating', 'containment', 'root_cause', 'corrective'].includes(s)) return 'wait';
  if (['pending', 'received', 'new'].includes(s)) return 'todo';
  if (['lost', 'rejected', 'spam', 'expired', 'cancelled'].includes(s)) return 'plain';
  return 'plain';
}

function statusChip(status) {
  if (!status) return el('span', { class: 'sub', text: '–' });
  return el('span', { class: 'chip chip--' + statusTone(status), text: String(status).replace(/_/g, ' ') });
}

function humanKey(key) { return LABELS[key] || key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()); }

function readable(key, value) {
  if (value === null || value === undefined || value === '') return null;
  if (/(_at|_date)$/.test(key) && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return fmtDate(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
  if (typeof value === 'number' && /^(has_|paste_detected|ip_is_proxy_or_vpn|reminder|followup|visa_letter|verified|consumed)/.test(key)) return value ? 'Yes' : 'No';
  return String(value);
}

// ── List ──
function recordsView(name) {
  const cfg = RESOURCES[name];
  rec.name = name;
  rec.offset = 0;
  $('rec-title').textContent = cfg.title;
  $('rec-lead').textContent = cfg.lead;
  $('rec-q').value = '';
  $('rec-days').value = '';
  $('rec-archived').checked = false;
  $('rec-export').hidden = !(isAdmin() && state.me.totp_enabled);
  $('rec-status-wrap').hidden = true;
  $('rec-head').replaceChildren(...cfg.cols.map(([label]) => el('th', { scope: 'col', text: label })));
  loadRecords();
}

function recQuery() {
  const p = new URLSearchParams();
  const q = $('rec-q').value.trim();
  if (q) p.set('q', q);
  if ($('rec-days').value) p.set('days', $('rec-days').value);
  if ($('rec-status').value && !$('rec-status-wrap').hidden) p.set('status', $('rec-status').value);
  if ($('rec-archived').checked) p.set('archived', '1');
  return p;
}

async function loadRecords() {
  const cfg = RESOURCES[rec.name];
  const body = $('rec-rows');
  body.replaceChildren(el('tr', {}, el('td', { colspan: String(cfg.cols.length), class: 'sub', text: 'Loading…' })));
  const p = recQuery();
  if (rec.offset) p.set('offset', String(rec.offset));
  try {
    const data = await recApi('GET', `/${rec.name}?${p}`);
    rec.rows = data.rows;
    rec.total = data.total;
    if (data.statuses && $('rec-status-wrap').hidden) {
      $('rec-status').replaceChildren(el('option', { value: '', text: 'Any status' }), ...data.statuses.map((s) => el('option', { value: s, text: s })));
      $('rec-status-wrap').hidden = false;
    }
    if (!data.rows.length) {
      body.replaceChildren(el('tr', {}, el('td', { colspan: String(cfg.cols.length), class: 'empty', text: $('rec-archived').checked ? 'Nothing archived here.' : 'No records match.' })));
    } else {
      body.replaceChildren(...data.rows.map((r) => {
        const tr = el('tr', { class: 'rowlink', tabindex: '0', 'data-id': String(r.id), 'aria-label': `Open ${r[cfg.ref] || 'record'}` },
          ...cfg.cols.map(([, fn]) => el('td', {}, fn(r))));
        if (Number(r.risk_score) >= 40) tr.cells[0].append(el('span', { class: 'chip chip--bad risk', text: `Risk ${r.risk_score}` }));
        return tr;
      }));
    }
    const from = data.total ? rec.offset + 1 : 0;
    const to = Math.min(rec.offset + data.pageSize, data.total);
    $('rec-count').textContent = `${from}–${to} of ${data.total.toLocaleString('en-GB')}`;
    $('rec-prev').disabled = rec.offset === 0;
    $('rec-next').disabled = to >= data.total;
  } catch (e) {
    if (e.message !== 'signed out') body.replaceChildren(el('tr', {}, el('td', { colspan: String(cfg.cols.length), class: 'error', text: e.message })));
  }
}

// ── Detail ──
async function openRecord(id) {
  const cfg = RESOURCES[rec.name];
  const dialog = $('rec-dialog');
  $('rec-d-title').textContent = 'Loading…';
  $('rec-d-body').replaceChildren();
  $('rec-d-actions').replaceChildren();
  dialog.showModal();
  try {
    const data = await recApi('GET', `/${rec.name}/${id}`);
    rec.current = { id, ...data };
    const row = data.row;
    $('rec-d-title').textContent = `${row[cfg.ref] || 'Record'} · ${row.name || row.company_name || ''}`;
    const facts = el('dl', { class: 'facts' });
    for (const [key, value] of Object.entries(row)) {
      if (SKIP_DETAIL.has(key) || key === 'staff_note') continue;
      const text = readable(key, value);
      if (text === null) continue;
      facts.append(el('div', { class: 'facts__row' }, el('dt', { text: humanKey(key) }), el('dd', { text })));
    }
    const parts = [];
    if (row.archived_at) parts.push(el('p', { class: 'notice' }, `Archived on ${fmtDate(row.archived_at)}. Restore it to show it in the main list again.`));
    if (data.canEdit && data.statuses) {
      const sel = el('select', { id: 'rec-d-status' }, ...data.statuses.map((s) => el('option', { value: s, text: s })));
      sel.value = row.status || data.statuses[0];
      parts.push(el('div', { class: 'field' }, el('label', { for: 'rec-d-status', text: 'Status' }), sel));
    }
    if (data.canEdit) {
      parts.push(el('div', { class: 'field' },
        el('label', { for: 'rec-d-note', text: 'Staff note' }),
        Object.assign(el('textarea', { id: 'rec-d-note', rows: '3', maxlength: '2000' }), { value: row.staff_note || '' }),
        el('p', { class: 'hint', text: 'Only staff see this note.' })));
    } else if (row.staff_note) {
      parts.push(el('p', {}, el('strong', { text: 'Staff note: ' }), row.staff_note));
    }
    if (rec.name === 'suppliers' && row.has_profile_file) {
      parts.push(el('p', {}, el('button', { class: 'btn btn--small', type: 'button', 'data-rec': 'file' }, 'Download company profile (PDF)')));
    }
    parts.push(facts);
    $('rec-d-body').replaceChildren(...parts);
    const actions = [];
    if (data.canEdit) {
      actions.push(el('button', { class: 'btn btn--primary', type: 'button', 'data-rec': 'save' }, 'Save'));
      actions.push(el('button', { class: 'btn', type: 'button', 'data-rec': row.archived_at ? 'restore' : 'archive' }, row.archived_at ? 'Restore' : 'Archive'));
    }
    if (data.canDelete) actions.push(el('button', { class: 'btn btn--danger', type: 'button', 'data-rec': 'delete' }, 'Delete for good'));
    actions.push(el('button', { class: 'btn', type: 'button', 'data-close': '' }, 'Close'));
    $('rec-d-actions').replaceChildren(...actions);
  } catch (e) {
    $('rec-d-title').textContent = e.message === 'signed out' ? '' : e.message;
    $('rec-d-actions').replaceChildren(el('button', { class: 'btn', type: 'button', 'data-close': '' }, 'Close'));
  }
}

async function recAction(event) {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-close')) { $('rec-dialog').close(); return; }
  const act = button.dataset.rec;
  if (!act || !rec.current) return;
  const path = `/${rec.name}/${rec.current.id}`;
  button.disabled = true;
  try {
    if (act === 'save') {
      const body = {};
      if ($('rec-d-status')) body.status = $('rec-d-status').value;
      if ($('rec-d-note')) body.staff_note = $('rec-d-note').value;
      await recApi('PATCH', path, body);
      toast('Saved');
      $('rec-dialog').close();
      loadRecords();
    }
    if (act === 'archive' || act === 'restore') {
      await recApi('PATCH', path, { archived: act === 'archive' });
      toast(act === 'archive' ? 'Archived' : 'Restored');
      $('rec-dialog').close();
      loadRecords();
    }
    if (act === 'file') {
      const blob = await recApi('GET', `${path}/file`);
      download(blob, `supplier-${rec.current.id}-profile.pdf`);
    }
    if (act === 'delete') {
      $('rec-dialog').close();
      const ref = rec.current.row[RESOURCES[rec.name].ref] || 'this record';
      if (!(await typedConfirm(ref))) return;
      await recApi('DELETE', path, null, { 'X-Confirm': 'DELETE' });
      toast(`${ref} deleted`);
      loadRecords();
    }
  } catch (e) {
    toast(e.message);
  } finally {
    button.disabled = false;
  }
}

function typedConfirm(ref) {
  return new Promise((resolve) => {
    const dialog = $('del-dialog');
    $('del-ref').textContent = ref;
    $('del-input').value = '';
    $('del-yes').disabled = true;
    $('del-input').oninput = () => { $('del-yes').disabled = $('del-input').value.trim() !== 'DELETE'; };
    const done = (answer) => { dialog.close(); resolve(answer); };
    $('del-yes').onclick = () => done(true);
    $('del-no').onclick = () => done(false);
    dialog.oncancel = () => resolve(false);
    dialog.showModal();
    $('del-input').focus();
  });
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportRecords() {
  const button = $('rec-export');
  button.disabled = true;
  try {
    const blob = await recApi('GET', `/${rec.name}/export?${recQuery()}`);
    download(blob, `${rec.name}-${new Date().toISOString().slice(0, 10)}.csv`);
    toast('Export ready. It holds personal data, so keep it safe and delete it when done.');
  } catch (e) {
    toast(e.message);
  } finally {
    button.disabled = false;
  }
}

// ── Overview counts ──
async function recordSummaryCards() {
  try {
    const s = await recApi('GET', '/summary');
    const tones = { enquiries: 'blue', ndas: 'teal', agreements: 'teal', visits: 'violet', visitor_docs: 'violet', jobs: 'amber', complaints: 'red' };
    const paths = {
      enquiries: 'M4 6h16v12H4zM4 7l8 6 8-6', ndas: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', agreements: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
      visits: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', visitor_docs: 'M6 3h8l4 4v14H6zM14 3v4h4', jobs: 'M3 7h18v13H3zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
      complaints: 'M12 3l10 18H2zM12 10v5M12 18v.01',
    };
    const order = ['enquiries', 'jobs', 'complaints', 'ndas', 'agreements', 'visits', 'visitor_docs'];
    return order.filter((name) => s[name]).map((name) => [name, s[name]]).map(([name, c]) => kpi({
      label: RESOURCES[name].title,
      value: c.pending !== null && c.pending !== undefined ? c.pending : c.week,
      note: c.pending !== null && c.pending !== undefined ? `waiting · ${c.week} new this week · ${c.total} in all` : `new this week · ${c.total} in all`,
      href: '#' + name, path: paths[name], tone: tones[name],
    }));
  } catch {
    return [];
  }
}

function wireRecords() {
  let timer;
  $('rec-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { rec.offset = 0; loadRecords(); }, 350); });
  ['rec-days', 'rec-status', 'rec-archived'].forEach((id) => $(id).addEventListener('change', () => { rec.offset = 0; loadRecords(); }));
  $('rec-prev').addEventListener('click', () => { rec.offset = Math.max(0, rec.offset - 50); loadRecords(); });
  $('rec-next').addEventListener('click', () => { rec.offset += 50; loadRecords(); });
  $('rec-export').addEventListener('click', exportRecords);
  $('rec-rows').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) openRecord(Number(tr.dataset.id)); });
  $('rec-rows').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const tr = e.target.closest('tr[data-id]'); if (tr) openRecord(Number(tr.dataset.id)); } });
  $('rec-dialog').addEventListener('click', recAction);
}
