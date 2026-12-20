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
  $('nav').classList.remove('open');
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
  document.querySelectorAll('[data-admin]').forEach((li) => { li.hidden = !isAdmin(); });
  document.querySelectorAll('[data-needs]').forEach((li) => { li.hidden = !canSee(li.dataset.needs); });
  $('who').textContent = `${state.me.full_name} · ${isAdmin() ? 'Admin' : 'Staff'}`;
  if (state.me.must_change_password) setNotice('Choose your own password before you continue.');
  else if (isAdmin() && !state.me.totp_enabled) setNotice('Turn on two-step sign-in in My account. Staff management stays locked until you do.');
  else setNotice('');
}

// ───────── Overview ─────────
function card(label, value, href, linkText) {
  return el('div', { class: 'card' },
    el('div', { class: 'card__label', text: label }),
    el('div', { class: 'card__value', text: value }),
    href ? el('a', { href, text: linkText }) : null);
}

async function loadOverview() {
  const box = $('overview-cards');
  box.replaceChildren(...[1, 2, 3].map(() => el('div', { class: 'card card--skeleton' }, el('div', { class: 'card__label', text: 'Loading' }), el('div', { class: 'card__value', text: '0' }))));
  const cards = [];
  const jobs = [];
  if (canSee('whatsapp')) {
    jobs.push(api('GET', '/stats').then((s) => {
      cards.push(card('WhatsApp chats waiting for a reply', s.needs_reply, 'dashboard.html', 'Open inbox'));
      cards.push(card('Customers who wrote today', s.today_customers, 'dashboard.html', 'Open inbox'));
      cards.push(card('Escalated chats', s.escalated, 'dashboard.html', 'Open inbox'));
    }).catch(() => cards.push(card('WhatsApp', 'Not available'))));
  }
  if (canSee('enquiries')) {
    jobs.push(api('GET', '/inquiries').then((rows) => {
      const pending = rows.filter((r) => (r.status || 'pending') === 'pending').length;
      cards.push(card('Website enquiries not yet answered', pending, 'dashboard.html', 'Open enquiries'));
    }).catch(() => cards.push(card('Website enquiries', 'Not available'))));
  }
  await Promise.all(jobs);
  if (!cards.length) {
    cards.push(el('div', { class: 'card' }, el('p', { text: 'You do not have access to any section yet. Ask the admin to give you access.' })));
  }
  box.replaceChildren(...cards);
}

// ───────── Staff ─────────
function accessTags(user) {
  if (user.role === 'admin') return [el('span', { class: 'tag tag--ok', text: 'Everything' })];
  const entries = Object.entries(user.permissions || {});
  if (!entries.length) return [el('span', { class: 'tag tag--off', text: 'No access' })];
  return entries.map(([section, level]) => el('span', { class: 'tag', text: `${SECTION_LABELS[section] || section}: ${level === 'edit' ? 'edit' : 'view'}` }));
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
        el('button', { class: 'btn btn--ghost btn--small', type: 'button', 'data-act': 'edit', 'data-id': user.id, text: 'Edit access' }),
        el('button', { class: 'btn btn--ghost btn--small', type: 'button', 'data-act': 'reset', 'data-id': user.id, text: 'Reset password' }),
        el('button', { class: 'btn btn--ghost btn--small', type: 'button', 'data-act': 'signout', 'data-id': user.id, text: 'Sign out' }),
        user.status === 'active'
          ? el('button', { class: 'btn btn--danger btn--small', type: 'button', 'data-act': 'disable', 'data-id': user.id, text: 'Disable' })
          : el('button', { class: 'btn btn--small', type: 'button', 'data-act': 'enable', 'data-id': user.id, text: 'Enable' }),
      );
    }
    return el('tr', {},
      el('td', {}, el('div', { text: user.full_name }), el('div', { class: 'sub', text: user.email })),
      el('td', {}, ...accessTags(user)),
      el('td', {}, el('span', { class: 'tag ' + (user.totp_enabled ? 'tag--ok' : 'tag--warn'), text: user.totp_enabled ? 'On' : 'Off' })),
      el('td', { text: fmtDate(user.last_login_at) }),
      el('td', {},
        el('span', { class: 'tag ' + (user.status === 'active' ? 'tag--ok' : 'tag--off'), text: user.status === 'active' ? 'Active' : 'Disabled' }),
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
    const open = $('nav').classList.toggle('open');
    $('menu-btn').setAttribute('aria-expanded', String(open));
  });
  $('sign-out').addEventListener('click', signOutHere);
  $('add-staff-btn').addEventListener('click', () => openStaffDialog(null));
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
