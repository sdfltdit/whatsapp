'use strict';

const API = 'https://qxlwlevbmyyhuooulfza.supabase.co/functions/v1/dashboard-api';

const SECTION_LABELS = {
  whatsapp: 'WhatsApp inbox',
  enquiries: 'Website enquiries',
  nda: 'NDAs',
  agreements: 'Agreements',
  complaints: 'Complaints',
  meetings: 'Meetings and visits',
  jobs: 'Jobs and applicants',
  suppliers: 'Suppliers',
};

const ACTION_LABELS = {
  login: 'Signed in',
  login_failed: 'Failed sign-in',
  login_failed_code: 'Wrong two-step code',
  backup_code_used: 'Used a backup code',
  password_changed: 'Changed password',
  signed_out_everywhere: 'Signed out everywhere',
  two_step_enabled: 'Turned on two-step sign-in',
  staff_created: 'Added staff',
  staff_updated: 'Changed staff access',
  staff_password_reset: 'Reset staff password',
  staff_signed_out: 'Signed out a staff member',
  'PATCH /conversation-status': 'Changed chat status',
  'PATCH /conversation-bot-pause': 'Paused or resumed the bot',
  'PATCH /message-delete': 'Deleted a message',
  'POST /send-text': 'Replied on WhatsApp',
  'POST /send-media': 'Sent a file on WhatsApp',
  'POST /forward': 'Forwarded a message',
  'POST /conversation-delete': 'Deleted a chat',
  'PATCH /inquiries-status': 'Changed enquiry status',
};

const state = { me: null, staff: [], auditBefore: null, editing: null };

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function toast(message) {
  const box = $('toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove('show'), 2600);
}

function signOutHere() {
  localStorage.removeItem('sdf_session_token');
  localStorage.removeItem('sdf_user');
  window.location.replace('index.html');
}

async function api(method, path, body, attempt = 0) {
  const token = localStorage.getItem('sdf_session_token');
  if (!token) { signOutHere(); throw new Error('signed out'); }
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    if (attempt < 2 && method === 'GET') {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      return api(method, path, body, attempt + 1);
    }
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  if (res.status === 401) { signOutHere(); throw new Error('signed out'); }
  let data = {};
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) {
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.data = data;
    error.status = res.status;
    throw error;
  }
  return data;
}

function fmtDate(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function isAdmin() { return state.me && state.me.role === 'admin'; }
function canSee(section) { return !!(state.me && state.me.permissions && state.me.permissions[section]); }

// ───────── Navigation ─────────
function showView(name) {
  const allowed = ['overview', 'account'];
  if (isAdmin()) allowed.push('staff', 'audit');
  if (state.me.must_change_password) name = 'account';
  if (!allowed.includes(name)) name = 'overview';
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + name; });
  document.querySelectorAll('.nav a[data-view]').forEach((a) => {
    if (a.dataset.view === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('side').classList.remove('open');
  $('menu-btn').setAttribute('aria-expanded', 'false');
  if (name === 'overview') loadOverview();
  if (name === 'staff') loadStaff();
  if (name === 'audit') loadAudit(true);
  if (name === 'account') renderAccount();
  $('main').focus({ preventScroll: true });
}

function route() { showView((location.hash || '#overview').slice(1)); }

function setNotice(text) {
  const box = $('notice');
  box.textContent = text || '';
  box.hidden = !text;
}

function applyNav() {
  document.querySelectorAll('[data-admin]').forEach((node) => { node.hidden = !isAdmin(); });
  document.querySelectorAll('[data-needs]').forEach((li) => { li.hidden = !canSee(li.dataset.needs); });
  document.querySelectorAll('[data-group]').forEach((group) => {
    group.hidden = !group.querySelector('[data-needs]:not([hidden])');
  });
  const name = state.me.full_name || state.me.email;
  $('me-avatar').textContent = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  $('me-name').textContent = name;
  $('me-role').textContent = `${isAdmin() ? 'Admin' : 'Staff'} · 2-step ${state.me.totp_enabled ? 'on' : 'off'}`;
  if (state.me.must_change_password) setNotice('Choose your own password before you continue.');
  else if (isAdmin() && !state.me.totp_enabled) setNotice('Turn on two-step sign-in in My account. Staff management stays locked until you do.');
  else setNotice('');
}

// ───────── Overview ─────────
const ICONS = {
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  alert: 'M12 3l10 18H2zM12 10v5M12 18v.01',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 0 0 0-6M22 21c0-3-2-5-4-5.5',
  plus: 'M12 5v14M5 12h14',
};

function icon(path, size = 18, width = '1.9') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ 'aria-hidden': 'true', width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v);
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}

function kpi({ label, value, note, href, path, tone }) {
  return el(href ? 'a' : 'div', { class: 'card kpi', href },
    el('span', { class: 'kpi__top' }, el('span', { class: 'kpi__icon tone-' + tone }, icon(path)), el('span', { class: 'kpi__label', text: label })),
    el('span', { class: 'kpi__value', text: value }),
    el('span', { class: 'kpi__note', text: note || '' }));
}

function greeting() {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dhaka' }));
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = (state.me.full_name || '').split(/\s+/)[0];
  $('h-overview').textContent = first ? `${part}, ${first}` : part;
  $('today-line').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Dhaka' });
}

function quickActions() {
  const box = $('quick-actions');
  const list = [];
  if (canSee('whatsapp')) list.push(el('a', { class: 'btn btn--primary', href: 'dashboard.html' }, icon(ICONS.chat), 'Open inbox'));
  if (isAdmin() && state.me.totp_enabled) list.push(el('button', { class: 'btn', type: 'button', 'data-quick': 'add-staff' }, icon(ICONS.plus), 'Add staff'));
  if (!state.me.totp_enabled) list.push(el('a', { class: 'btn', href: '#account' }, icon(ICONS.plus), 'Turn on two-step sign-in'));
  box.replaceChildren(...list);
  box.hidden = !list.length;
}

async function loadOverview() {
  greeting();
  quickActions();
  const box = $('overview-cards');
  box.replaceChildren(...[1, 2, 3, 4].map(() => el('div', { class: 'card kpi kpi--loading', 'aria-hidden': 'true' }, el('span', { class: 'kpi__label', text: 'Loading' }), el('span', { class: 'kpi__value', text: '00' }))));
  const cards = [];
  const jobs = [];
  if (canSee('whatsapp')) {
    jobs.push(api('GET', '/stats').then((s) => {
      cards.push(kpi({ label: 'Chats waiting for a reply', value: s.needs_reply, note: 'Last 7 days, not resolved', href: 'dashboard.html', path: ICONS.chat, tone: 'teal' }));
      cards.push(kpi({ label: 'Customers who wrote today', value: s.today_customers, note: `${s.today_inbound} messages in, ${s.today_outbound} out`, href: 'dashboard.html', path: ICONS.people, tone: 'violet' }));
      cards.push(kpi({ label: 'Escalated chats', value: s.escalated, note: s.missed ? `${s.missed} missed` : 'None missed', href: 'dashboard.html', path: ICONS.alert, tone: s.escalated ? 'red' : 'amber' }));
    }).catch(() => cards.push(kpi({ label: 'WhatsApp', value: '–', note: 'Could not load. Try again shortly.', path: ICONS.chat, tone: 'red' }))));
  }
  if (canSee('enquiries')) {
    jobs.push(api('GET', '/inquiries').then((rows) => {
      const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const recent = rows.filter((r) => Date.parse(r.submitted_at || r.created_at || '') >= since);
      const pending = recent.filter((r) => (r.status || 'pending') === 'pending').length;
      cards.push(kpi({ label: 'Enquiries not yet marked contacted', value: pending, note: `${recent.length} received in the last 30 days`, href: 'dashboard.html', path: ICONS.mail, tone: 'blue' }));
    }).catch(() => cards.push(kpi({ label: 'Website enquiries', value: '–', note: 'Could not load. Try again shortly.', path: ICONS.mail, tone: 'red' }))));
  }
  await Promise.all(jobs);
  if (!cards.length) {
    cards.push(el('div', { class: 'card empty' }, el('p', { text: 'You do not have access to any section yet. Ask the admin to give you access.' })));
  }
  box.replaceChildren(...cards);
}

// ───────── Staff ─────────
function accessTags(user) {
  if (user.role === 'admin') return [el('span', { class: 'chip chip--ok', text: 'Everything' })];
  const entries = Object.entries(user.permissions || {});
  if (!entries.length) return [el('span', { class: 'chip chip--bad', text: 'No access' })];
  return entries.map(([section, level]) => el('span', { class: 'chip chip--plain', text: `${SECTION_LABELS[section] || section}: ${level === 'edit' ? 'edit' : 'view'}` }));
}

async function loadStaff() {
  const rows = $('staff-rows');
  if (!state.me.totp_enabled) {
    rows.replaceChildren(el('tr', {}, el('td', { colspan: '6', text: 'Turn on two-step sign-in in My account to manage staff.' })));
    $('add-staff-btn').hidden = true;
    return;
  }
  $('add-staff-btn').hidden = false;
  rows.replaceChildren(el('tr', {}, el('td', { colspan: '6', text: 'Loading staff…' })));
  try {
    state.staff = await api('GET', '/staff');
  } catch (e) {
    rows.replaceChildren(el('tr', {}, el('td', { colspan: '6', text: e.message })));
    return;
  }
  rows.replaceChildren(...state.staff.map((user) => {
    const self = user.email === state.me.email;
    const locked = user.role === 'admin';
    const actions = el('div', { class: 'row-actions' });
    if (!locked && !self) {
      actions.append(
        el('button', { class: 'btn btn--small', type: 'button', 'data-act': 'edit', 'data-id': user.id, text: 'Edit access' }),
        el('button', { class: 'btn btn--small', type: 'button', 'data-act': 'reset', 'data-id': user.id, text: 'Reset password' }),
        el('button', { class: 'btn btn--small', type: 'button', 'data-act': 'signout', 'data-id': user.id, text: 'Sign out' }),
        user.status === 'active'
          ? el('button', { class: 'btn btn--danger btn--small', type: 'button', 'data-act': 'disable', 'data-id': user.id, text: 'Disable' })
          : el('button', { class: 'btn btn--primary btn--small', type: 'button', 'data-act': 'enable', 'data-id': user.id, text: 'Enable' }),
      );
    }
    return el('tr', {},
      el('td', {}, el('div', { class: 'strong', text: user.full_name }), el('div', { class: 'sub', text: user.email })),
      el('td', {}, ...accessTags(user)),
      el('td', {}, el('span', { class: 'chip ' + (user.totp_enabled ? 'chip--ok' : 'chip--todo'), text: user.totp_enabled ? 'On' : 'Off' })),
      el('td', { text: fmtDate(user.last_login_at) }),
      el('td', {},
        el('span', { class: 'chip ' + (user.status === 'active' ? 'chip--ok' : 'chip--bad'), text: user.status === 'active' ? 'Active' : 'Disabled' }),
        user.must_change_password ? el('div', { class: 'sub', text: 'Has not set a password yet' }) : null),
      el('td', {}, actions));
  }));
}

function permGrid(current) {
  const grid = $('perm-grid');
  grid.replaceChildren(...Object.entries(SECTION_LABELS).map(([section, label]) => {
    const id = 'perm-' + section;
    const select = el('select', { id, 'data-section': section },
      el('option', { value: '', text: 'No access' }),
      el('option', { value: 'view', text: 'Can view' }),
      el('option', { value: 'edit', text: 'Can view and edit' }));
    select.value = (current && current[section]) || '';
    return el('div', { class: 'perm__row' }, el('label', { for: id, text: label }), select);
  }));
}

function readPerms() {
  const out = {};
  document.querySelectorAll('#perm-grid select').forEach((s) => { if (s.value) out[s.dataset.section] = s.value; });
  return out;
}

function openStaffDialog(user) {
  state.editing = user || null;
  $('staff-dialog-title').textContent = user ? `Edit access for ${user.full_name}` : 'Add staff';
  $('staff-name').value = user ? user.full_name : '';
  $('staff-email').value = user ? user.email : '';
  $('staff-email').disabled = !!user;
  $('staff-error').textContent = '';
  permGrid(user ? user.permissions : {});
  $('staff-dialog').showModal();
  $('staff-name').focus();
}

async function saveStaff(event) {
  event.preventDefault();
  const button = $('staff-save');
  const name = $('staff-name').value.trim();
  const email = $('staff-email').value.trim();
  const permissions = readPerms();
  if (name.length < 2) { $('staff-error').textContent = 'Enter the person’s name.'; $('staff-name').focus(); return; }
  if (!state.editing && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { $('staff-error').textContent = 'Enter a valid email address.'; $('staff-email').focus(); return; }
  if (!Object.keys(permissions).length && !state.editing) { $('staff-error').textContent = 'Give access to at least one section.'; return; }
  button.disabled = true;
  try {
    if (state.editing) {
      await api('PATCH', '/staff', { id: state.editing.id, full_name: name, permissions });
      $('staff-dialog').close();
      toast('Access saved');
    } else {
      const data = await api('POST', '/staff', { email, full_name: name, permissions });
      $('staff-dialog').close();
      showSecret(`${name} can now sign in with ${email} and this temporary password.`, data.temporary_password);
    }
    loadStaff();
  } catch (e) {
    $('staff-error').textContent = e.message;
  } finally {
    button.disabled = false;
  }
}

function showSecret(text, value) {
  $('secret-text').textContent = text;
  $('secret-value').textContent = value;
  $('secret-dialog').showModal();
}

function confirmAction(title, text, yesLabel) {
  return new Promise((resolve) => {
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yesLabel;
    const dialog = $('confirm-dialog');
    const done = (answer) => { dialog.close(); resolve(answer); };
    $('confirm-yes').onclick = () => done(true);
    dialog.querySelector('[data-close]').onclick = () => done(false);
    dialog.oncancel = () => resolve(false);
    dialog.showModal();
  });
}

async function staffAction(event) {
  const button = event.target.closest('button[data-act]');
  if (!button) return;
  const user = state.staff.find((u) => u.id === button.dataset.id);
  if (!user) return;
  const act = button.dataset.act;
  try {
    if (act === 'edit') return openStaffDialog(user);
    if (act === 'reset') {
      if (!(await confirmAction('Reset password?', `${user.full_name} will be signed out and must sign in with a new temporary password. Their two-step sign-in is also reset.`, 'Reset password'))) return;
      const data = await api('POST', '/staff/reset-password', { id: user.id });
      showSecret(`New temporary password for ${user.full_name}.`, data.temporary_password);
    }
    if (act === 'signout') {
      await api('POST', '/staff/sign-out', { id: user.id });
      toast(`${user.full_name} is signed out on every device`);
    }
    if (act === 'disable') {
      if (!(await confirmAction('Disable this account?', `${user.full_name} will be signed out at once and cannot sign in until you enable the account again.`, 'Disable'))) return;
      await api('PATCH', '/staff', { id: user.id, status: 'disabled' });
      toast('Account disabled');
    }
    if (act === 'enable') {
      await api('PATCH', '/staff', { id: user.id, status: 'active' });
      toast('Account enabled');
    }
    loadStaff();
  } catch (e) {
    toast(e.message);
  }
}

// ───────── Activity log ─────────
async function loadAudit(reset) {
  const rows = $('audit-rows');
  if (!state.me.totp_enabled) {
    rows.replaceChildren(el('tr', {}, el('td', { colspan: '5', text: 'Turn on two-step sign-in in My account to see the activity log.' })));
    return;
  }
  if (reset) { state.auditBefore = null; rows.replaceChildren(el('tr', {}, el('td', { colspan: '5', text: 'Loading…' }))); }
  try {
    const list = await api('GET', '/audit?limit=100' + (state.auditBefore ? '&before=' + state.auditBefore : ''));
    if (reset) rows.replaceChildren();
    if (!list.length && reset) rows.append(el('tr', {}, el('td', { colspan: '5', text: 'No activity yet.' })));
    for (const entry of list) {
      rows.append(el('tr', {},
        el('td', { text: fmtDate(entry.created_at) }),
        el('td', { text: entry.staff_email || 'Unknown visitor' }),
        el('td', { text: ACTION_LABELS[entry.action] || entry.action }),
        el('td', { class: 'sub', text: entry.target || '' }),
        el('td', { class: 'sub', text: entry.ip || '' })));
    }
    state.auditBefore = list.length ? list[list.length - 1].id : state.auditBefore;
    $('audit-more').hidden = list.length < 100;
  } catch (e) {
    rows.replaceChildren(el('tr', {}, el('td', { colspan: '5', text: e.message })));
  }
}

// ───────── My account ─────────
function renderAccount() {
  $('account-intro').textContent = `Signed in as ${state.me.email}.`;
  const on = state.me.totp_enabled;
  $('two-step-status').textContent = on
    ? 'Two-step sign-in is on. You need your password and a code from your phone to sign in.'
    : isAdmin()
      ? 'Two-step sign-in is off. As an admin you must turn it on before you can manage staff.'
      : 'Two-step sign-in adds a code from your phone to every sign-in, so a stolen password alone is not enough.';
  $('two-step-start').hidden = on || state.me.must_change_password;
  if (state.me.must_change_password) $('pw-current').focus();
}

async function changePassword(event) {
  event.preventDefault();
  const error = $('pw-error');
  const current = $('pw-current').value;
  const next = $('pw-next').value;
  error.textContent = '';
  if (next.length < 12) { error.textContent = 'Use at least 12 characters.'; $('pw-next').focus(); return; }
  if (next !== $('pw-repeat').value) { error.textContent = 'The two new passwords do not match.'; $('pw-repeat').focus(); return; }
  const button = event.submitter || event.target.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const data = await api('POST', '/change-password', { current, next });
    localStorage.setItem('sdf_session_token', data.token);
    event.target.reset();
    toast('Password changed. Other devices are signed out.');
    await loadMe();
    if (!isAdmin() && canSee('whatsapp') && location.hash !== '#account') window.location.replace('dashboard.html');
    else route();
  } catch (e) {
    error.textContent = e.message;
  } finally {
    button.disabled = false;
  }
}

async function startTwoStep() {
  try {
    const data = await api('POST', '/two-step/setup');
    const qr = qrcode(0, 'M');
    qr.addData(data.uri);
    qr.make();
    $('two-step-qr').src = qr.createDataURL(5, 2);
    $('two-step-key').textContent = data.secret.replace(/(.{4})/g, '$1 ').trim();
    $('two-step-setup').hidden = false;
    $('two-step-start').hidden = true;
    $('two-step-code').focus();
  } catch (e) {
    toast(e.message);
  }
}

async function confirmTwoStep(event) {
  event.preventDefault();
  const code = $('two-step-code').value.replace(/\s/g, '');
  const error = $('two-step-error');
  error.textContent = '';
  if (!/^\d{6}$/.test(code)) { error.textContent = 'Enter the 6 digits from your app.'; return; }
  try {
    const data = await api('POST', '/two-step/enable', { code });
    $('two-step-setup').hidden = true;
    $('backup-codes').replaceChildren(...data.backup_codes.map((c) => el('li', { text: c })));
    $('backup-box').hidden = false;
    $('backup-copy').onclick = () => copy(data.backup_codes.join('\n'), 'Backup codes copied');
    await loadMe();
    renderAccount();
  } catch (e) {
    error.textContent = e.message;
  }
}

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Copy failed. Select the text and copy it by hand.'); }
}

async function signOutEverywhere() {
  if (!(await confirmAction('Sign out everywhere?', 'Every phone and computer signed in to your account will be signed out, including this one.', 'Sign out everywhere'))) return;
  try { await api('POST', '/sign-out-everywhere'); } catch { /* signed out either way */ }
  signOutHere();
}

// ───────── Start ─────────
async function loadMe() {
  state.me = await api('GET', '/me');
  localStorage.setItem('sdf_user', JSON.stringify({ email: state.me.email, full_name: state.me.full_name, role: state.me.role, permissions: state.me.permissions, must_change_password: state.me.must_change_password }));
  applyNav();
}

function wire() {
  window.addEventListener('hashchange', route);
  $('menu-btn').addEventListener('click', () => {
    const open = $('side').classList.toggle('open');
    $('menu-btn').setAttribute('aria-expanded', String(open));
  });
  $('sign-out').addEventListener('click', signOutHere);
  $('add-staff-btn').addEventListener('click', () => openStaffDialog(null));
  $('quick-actions').addEventListener('click', (e) => { if (e.target.closest('[data-quick="add-staff"]')) openStaffDialog(null); });
  $('staff-form').addEventListener('submit', saveStaff);
  $('staff-rows').addEventListener('click', staffAction);
  $('audit-more').addEventListener('click', () => loadAudit(false));
  $('password-form').addEventListener('submit', changePassword);
  $('two-step-start').addEventListener('click', startTwoStep);
  $('two-step-form').addEventListener('submit', confirmTwoStep);
  $('sign-out-all').addEventListener('click', signOutEverywhere);
  $('secret-copy').addEventListener('click', () => copy($('secret-value').textContent, 'Password copied'));
  document.querySelectorAll('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
}

(async () => {
  wire();
  try {
    await loadMe();
    route();
  } catch (e) {
    if (e.message !== 'signed out') setNotice(e.message);
  }
})();
