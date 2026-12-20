// SDF Inbox: WhatsApp and Facebook chats for staff. Every call goes to the dashboard-api
// function with the signed session token; nothing secret lives in this file.
(function () {
  'use strict';

  const API = 'https://qxlwlevbmyyhuooulfza.supabase.co/functions/v1/dashboard-api';
  const PANEL_API = 'https://panel-api.sdfltd.com/v1';
  const MEDIA_ORIGIN = 'https://qxlwlevbmyyhuooulfza.supabase.co/';
  const VAPID_PUBLIC_KEY = 'BBcS1x9CTarS8p0sdAQF_KjjPiG_0P_vgHsIuMQXNdr43ai1AfJFetaTmPsyIQcpBY5kYn1fBNN-G13m2Fxrt5A';
  const DAY = 24 * 60 * 60 * 1000;
  const MB = 1024 * 1024;
  const LIMITS = { image: 5 * MB, video: 16 * MB, audio: 16 * MB, document: 100 * MB };
  const AUDIO_TYPES = ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr', 'audio/ogg'];
  const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'];
  const OFFICE_EXT = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
  const TABS = [
    ['all', 'All'], ['mine', 'Mine'], ['unread', 'Unread'], ['reply', 'Need reply'], ['escalated', 'Escalated'],
    ['human', 'With staff'], ['resolved', 'Resolved'], ['blocked', 'Blocked'],
  ];
  const SERVER_TABS = { escalated: 'status=escalated', resolved: 'status=resolved', blocked: 'status=blocked', human: 'human=1' };
  const DEFAULT_QUICK = [
    'Hi, thanks for contacting SDF Clothing. How can we help you today?',
    'Could you share the product type, quantity and design details so we can prepare a quote?',
    'Thank you. Our team will get back to you shortly.',
    'Could you share your email address so we can send the details?',
  ];
  const COUNTRY_CODES = [
    ['880', 'Bangladesh'], ['1', 'USA or Canada'], ['44', 'United Kingdom'], ['49', 'Germany'], ['33', 'France'],
    ['39', 'Italy'], ['34', 'Spain'], ['31', 'Netherlands'], ['32', 'Belgium'], ['45', 'Denmark'], ['46', 'Sweden'],
    ['47', 'Norway'], ['48', 'Poland'], ['41', 'Switzerland'], ['43', 'Austria'], ['353', 'Ireland'], ['351', 'Portugal'],
    ['61', 'Australia'], ['64', 'New Zealand'], ['91', 'India'], ['92', 'Pakistan'], ['94', 'Sri Lanka'], ['977', 'Nepal'],
    ['86', 'China'], ['852', 'Hong Kong'], ['81', 'Japan'], ['82', 'South Korea'], ['971', 'UAE'], ['966', 'Saudi Arabia'],
    ['974', 'Qatar'], ['965', 'Kuwait'], ['968', 'Oman'], ['60', 'Malaysia'], ['65', 'Singapore'], ['62', 'Indonesia'],
    ['66', 'Thailand'], ['84', 'Vietnam'], ['63', 'Philippines'], ['90', 'Turkey'], ['20', 'Egypt'], ['27', 'South Africa'],
    ['234', 'Nigeria'], ['254', 'Kenya'], ['212', 'Morocco'], ['7', 'Russia'], ['55', 'Brazil'], ['52', 'Mexico'],
    ['54', 'Argentina'], ['57', 'Colombia'], ['56', 'Chile'], ['218', 'Libya'], ['213', 'Algeria'], ['216', 'Tunisia'],
  ].sort((a, b) => b[0].length - a[0].length);

  const ICONS = {
    back: 'M15 18l-6-6 6-6', search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM20 20l-4-4',
    more: 'M12 5.5h.01M12 12h.01M12 18.5h.01', info: 'M12 22a10 10 0 1 0 0-20a10 10 0 0 0 0 20zM12 16v-5M12 8h.01',
    close: 'M6 6l12 12M18 6L6 18', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
    chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
    attach: 'M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5',
    bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v4',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7z',
    doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    download: 'M12 4v11M7 10l5 5 5-5M5 20h14', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    logout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
    forward: 'M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    check: 'M5 12l5 5L20 7', block: 'M12 22a10 10 0 1 0 0-20a10 10 0 0 0 0 20zM5 5l14 14',
    bot: 'M12 3v3M5 8h14v11H5zM9 13h.01M15 13h.01M9 16.5h6', user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    alert: 'M12 3l10 18H2zM12 10v5M12 18v.01', flag: 'M5 21V4h11l-2 4 2 4H5', undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    clock: 'M12 22a10 10 0 1 0 0-20a10 10 0 0 0 0 20zM12 7v5l3 2', open: 'M14 4h6v6M20 4l-9 9M19 14v6H4V5h6',
    smile: 'M12 22a10 10 0 1 0 0-20a10 10 0 0 0 0 20zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
    settings: 'M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    volume: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
    keyboard: 'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10',
    send: 'M3.4 20.4l17.4-7.5a1 1 0 0 0 0-1.8L3.4 3.6a.7.7 0 0 0-1 .8L4.6 11 14 12l-9.4 1-2.2 6.6a.7.7 0 0 0 1 .8z',
  };
  const FILLED = new Set(['send']);

  const $ = (id) => document.getElementById(id);
  const S = {
    me: null, canEdit: false, isAdmin: false,
    convs: [], older: [], hasMoreConvs: false, tab: 'all', tabRows: null, search: '', searchRows: null,
    needsReply: new Set(), stats: null, listSig: '', firstLoad: true, unreadSeen: new Map(),
    activeId: null, active: null, msgs: new Map(), order: [], hasOlder: false, lastInbound: null,
    nodes: new Map(), pending: [], replyTo: null, drafts: new Map(), lastSeenId: null, newBelow: 0,
    find: { hits: [], index: -1 }, busy: { convs: false, msgs: false, stats: false },
    recorder: null, recordChunks: [], recordStart: 0, recordTimer: 0, recordStream: null,
    team: [], records: null, notes: null, detailFor: null, detailSig: '',
    pickQueue: [], fwdMessage: null, fwdTarget: null, notifyOk: false, online: true, stick: true, popScroll: 0,
  };
  let pendingSeq = 0;

  // ───────────── Small helpers ─────────────
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }

  function icon(name, size) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const s = String(size || 20);
    svg.setAttribute('width', s);
    svg.setAttribute('height', s);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[name] || '');
    if (FILLED.has(name)) path.setAttribute('fill', 'currentColor');
    else {
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', name === 'more' ? '3' : '2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
    }
    svg.append(path);
    return svg;
  }

  function ticks(status) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '11');
    svg.setAttribute('viewBox', '0 0 16 11');
    svg.setAttribute('aria-hidden', 'true');
    const d = status === 'read' || status === 'delivered' ? ['M1 5.5L4.5 9L11 1.5', 'M5 5.5L8.5 9L15 1.5'] : ['M2 5.5L5.5 9L12 1.5'];
    for (const p of d) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', p);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.append(path);
    }
    svg.classList.add(status === 'read' ? 'ticks--read' : 'ticks');
    return svg;
  }

  let toastTimer = 0;
  function toast(text, bad) {
    const el = $('toast');
    el.textContent = text;
    el.classList.toggle('toast--bad', !!bad);
    el.classList.add('toast--show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('toast--show'), bad ? 5000 : 2600);
  }

  const isNarrow = () => window.matchMedia('(max-width: 759px)').matches;
  const isWide = () => window.matchMedia('(min-width: 1280px)').matches;
  const coarse = () => window.matchMedia('(pointer: coarse)').matches;
  const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

  function safeMedia(url) {
    return typeof url === 'string' && url.startsWith(MEDIA_ORIGIN) ? url : '';
  }

  function hashIndex(text, n) {
    let x = 0;
    for (const ch of String(text || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
    return x % n;
  }

  // Some people set a WhatsApp name made only of invisible characters (such as the Hangul filler).
  const visibleName = (name) => String(name || '').replace(/[\s\u115F\u1160\u3164\uFFA0\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]+/g, ' ').trim();

  function displayName(c) {
    if (!c) return 'Unknown';
    if (visibleName(c.contact_name)) return visibleName(c.contact_name);
    if (isHiddenNumber(c)) return 'WhatsApp user';
    if (c.phone_number && c.channel !== 'facebook') return `+${String(c.phone_number).replace(/^\+/, '')}`;
    return c.channel === 'facebook' ? 'Facebook user' : 'Unknown';
  }

  function avatar(c, size) {
    const name = displayName(c);
    const letters = (name.match(/\p{L}+/gu) || []).slice(0, 2).map((w) => Array.from(w)[0]).join('').toUpperCase();
    const el = h('span', { class: `avatar ${size ? 'avatar--' + size : ''} av-${hashIndex(c && c.id, 6)}`, 'aria-hidden': 'true' });
    if (letters) el.textContent = letters;
    else el.append(icon('user', size === 'lg' ? 32 : 20));
    if (size !== 'sm' && c) el.append(h('span', { class: `avatar__ch avatar__ch--${c.channel === 'facebook' ? 'fb' : 'wa'}`, text: c.channel === 'facebook' ? 'f' : '' }, c.channel === 'facebook' ? null : icon('chat', 10)));
    return el;
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function listTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    if (sameDay(d, now)) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const y = new Date(now.getTime() - DAY);
    if (sameDay(d, y)) return 'Yesterday';
    if (now - d < 6 * DAY) return d.toLocaleDateString('en-GB', { weekday: 'short' });
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : '2-digit' });
  }

  function dayLabel(d) {
    const now = new Date();
    if (sameDay(d, now)) return 'Today';
    if (sameDay(d, new Date(now.getTime() - DAY))) return 'Yesterday';
    if (now - d < 6 * DAY) return d.toLocaleDateString('en-GB', { weekday: 'long' });
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
  const fullTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

  function size(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0)} MB`;
  }

  // Someone who uses a WhatsApp username can hide their number; WhatsApp then gives a
  // business-scoped user ID such as "BD.1529…" instead, which starts with their country code.
  const isHiddenNumber = (c) => !!c && c.channel !== 'facebook' && !!c.phone_number && !/^\+?\d+$/.test(c.phone_number);

  function country(phone) {
    const region = /^([A-Z]{2})\./.exec(String(phone || ''));
    if (region) {
      try { return new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(region[1]) || region[1]; } catch (e) { return region[1]; }
    }
    const digits = String(phone || '').replace(/\D/g, '');
    for (const [code, name] of COUNTRY_CODES) if (digits.startsWith(code)) return name;
    return 'Unknown';
  }

  function previewText(text) {
    const m = /^\[(image|video|audio|voice|document|sticker)\]\s*(.*)$/s.exec(String(text || ''));
    if (!m) return String(text || '');
    const label = { image: 'Photo', video: 'Video', audio: 'Voice note', voice: 'Voice note', document: 'Document', sticker: 'Sticker' }[m[1]];
    const rest = m[2].trim();
    return rest && rest !== label ? `${label}: ${rest}` : label;
  }

  // ───────────── WhatsApp text formatting (bold, italic, strike, code, links) ─────────────
  // Built at run time so an older phone browser without look-behind support falls back to
  // simpler patterns instead of stopping the whole inbox.
  function emphasis(mark) {
    const e = mark === '*' ? '\\*' : mark;
    try {
      return new RegExp(`(?<![\\p{L}\\p{N}${e}])${e}(?!\\s)([^${e}\\n]+?)(?<!\\s)${e}(?![\\p{L}\\p{N}${e}])`, 'u');
    } catch (err) {
      return new RegExp(`${e}([^${e}\\n\\s][^${e}\\n]*?)${e}`);
    }
  }
  const RULES = [
    [/```([\s\S]+?)```/, (m) => h('pre', { text: m[1] })],
    [/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/i, (m) => h('a', { href: m[0], target: '_blank', rel: 'noopener noreferrer nofollow', text: m[0] })],
    [/`([^`\n]+)`/, (m) => h('code', { text: m[1] })],
    [emphasis('*'), (m) => h('strong', {}, format(m[1]))],
    [emphasis('_'), (m) => h('em', {}, format(m[1]))],
    [emphasis('~'), (m) => h('s', {}, format(m[1]))],
  ];
  function format(text) {
    let best = null;
    for (const [re, make] of RULES) {
      const m = re.exec(text);
      if (m && (!best || m.index < best.m.index)) best = { m, make };
    }
    if (!best) return [document.createTextNode(text)];
    const { m, make } = best;
    return [...(m.index ? format(text.slice(0, m.index)) : []), make(m), ...format(text.slice(m.index + m[0].length))];
  }

  // ───────────── API ─────────────
  class ApiError extends Error {
    constructor(message, status, data) { super(message); this.status = status; this.data = data; }
  }

  function setLive(ok) {
    if (S.online === ok) return;
    S.online = ok;
    $('live').classList.toggle('live--off', !ok);
    $('live-text').textContent = ok ? 'Live' : 'Reconnecting';
  }

  async function api(method, path, body) {
    const token = localStorage.getItem('sdf_session_token');
    if (!token) { signOut(); throw new ApiError('Signed out', 401); }
    const opts = { method, headers: { Authorization: `Bearer ${token}` } };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(API + path, opts);
    } catch (e) {
      setLive(false);
      throw new ApiError('No connection. Check the internet and try again.', 0);
    }
    setLive(true);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { signOut(); throw new ApiError('Please sign in again.', 401); }
    if (res.status === 403 && data.must_change_password) { window.location.href = 'admin.html#account'; throw new ApiError('Set a new password first.', 403); }
    if (!res.ok) throw new ApiError(data.error || 'Something went wrong. Please try again.', res.status, data);
    return data;
  }

  function upload(form, onProgress) {
    return new Promise((resolve, reject) => {
      const token = localStorage.getItem('sdf_session_token');
      const x = new XMLHttpRequest();
      x.open('POST', `${API}/send-media`);
      x.setRequestHeader('Authorization', `Bearer ${token}`);
      x.upload.addEventListener('progress', (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); });
      x.addEventListener('load', () => {
        let data = {};
        try { data = JSON.parse(x.responseText); } catch (e) { data = {}; }
        if (x.status === 401) { signOut(); reject(new Error('Please sign in again.')); return; }
        if (x.status >= 200 && x.status < 300) resolve(data);
        else reject(new Error(data.error || (x.status === 413 ? 'This file is too large to send.' : 'The file could not be sent. Please try again.')));
      });
      x.addEventListener('error', () => reject(new Error('No connection. Check the internet and try again.')));
      x.send(form);
    });
  }

  function signOut() {
    localStorage.removeItem('sdf_session_token');
    localStorage.removeItem('sdf_user');
    window.location.replace('index.html');
  }

  // ───────────── Conversations ─────────────
  function mapConv(c) {
    return {
      id: c.id, phone_number: c.phone_number || '', contact_name: c.contact_name || c.name || '',
      last_message: c.last_message || '', status: c.status || 'open', channel: c.channel || 'whatsapp',
      bot_paused: !!c.bot_paused, is_blocked: !!c.is_blocked, unread: c.unread_count || 0, wa_user_id: c.wa_user_id || '', assigned_to: c.assigned_to || null, verified_id: c.last_verified_customer_id || '',
      at: c.last_message_at || c.created_at, created_at: c.created_at,
    };
  }

  // Whoever wrote last comes first.
  const byLatest = (a, b) => (b.at || '').localeCompare(a.at || '');

  function findConv(id) {
    return S.convs.find((c) => c.id === id) || (S.tabRows || []).find((c) => c.id === id) || (S.searchRows || []).find((c) => c.id === id) || null;
  }

  async function loadConvs() {
    if (S.busy.convs) return;
    S.busy.convs = true;
    try {
      const rows = (await api('GET', '/conversations')).map(mapConv);
      notifyNew(rows);
      const have = new Set(rows.map((c) => c.id));
      S.convs = rows.concat(S.older.filter((c) => !have.has(c.id))).sort(byLatest);
      if (!S.older.length) S.hasMoreConvs = rows.length >= 100;
      if (SERVER_TABS[S.tab]) await loadTab(true);
      if (S.activeId) {
        const fresh = findConv(S.activeId);
        if (fresh && S.active) Object.assign(S.active, fresh, { unread: S.active.unread });
      }
      renderList();
      renderTabs();
    } catch (e) {
      if (e.status !== 401) setLive(false);
    } finally {
      S.busy.convs = false;
    }
  }

  async function loadTab(quiet) {
    const query = SERVER_TABS[S.tab];
    if (!query) { S.tabRows = null; return; }
    try {
      S.tabRows = (await api('GET', `/conversations?limit=100&${query}`)).map(mapConv);
    } catch (e) {
      if (!quiet) toast(e.message, true);
    }
  }

  async function loadOlderConvs(btn) {
    btn.disabled = true;
    btn.textContent = 'Loading…';
    try {
      const offset = 100 + S.older.length;
      const rows = (await api('GET', `/conversations?limit=100&offset=${offset}`)).map(mapConv);
      const have = new Set(S.convs.map((c) => c.id));
      const fresh = rows.filter((c) => !have.has(c.id));
      S.older = S.older.concat(fresh);
      S.convs = S.convs.concat(fresh).sort(byLatest);
      S.hasMoreConvs = rows.length >= 100;
    } catch (e) {
      toast(e.message, true);
    }
    S.listSig = '';
    renderList();
  }

  async function loadStats() {
    if (S.busy.stats) return;
    S.busy.stats = true;
    try {
      const s = await api('GET', '/stats');
      S.stats = s;
      S.needsReply = new Set(s.needs_reply_ids || []);
      $('k-reply').textContent = s.needs_reply ?? '–';
      $('k-esc').textContent = s.escalated ?? '–';
      $('k-cust').textContent = s.today_customers ?? '–';
      $('k-out').textContent = s.today_outbound ?? '–';
      renderTabs();
      if (S.tab === 'reply') renderList();
    } catch (e) {
      // Counts refresh on the next round.
    } finally {
      S.busy.stats = false;
    }
  }

  // A beep and, on the web with the page hidden, a system notification when a customer writes.
  // The Android app gets its alerts from the server, so it only beeps here.
  function notifyNew(rows) {
    if (S.firstLoad) {
      rows.forEach((c) => S.unreadSeen.set(c.id, c.unread));
      S.firstLoad = false;
      return;
    }
    let beep = false;
    for (const c of rows) {
      const before = S.unreadSeen.get(c.id) || 0;
      S.unreadSeen.set(c.id, c.unread);
      if (c.unread > before && c.status !== 'blocked' && (c.id !== S.activeId || document.hidden)) {
        beep = true;
        if (document.hidden && !isNative() && S.notifyOk && 'Notification' in window) {
          try { new Notification(displayName(c), { body: previewText(c.last_message).slice(0, 140), icon: 'icon-192.png', tag: c.id }); } catch (e) { /* not allowed here */ }
        }
      }
    }
    if (beep) playBeep();
  }

  const soundOn = () => localStorage.getItem('sdf_inbox_sound') !== 'off';

  let audioCtx = null;
  function playBeep() {
    if (!soundOn()) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
      osc.start(audioCtx.currentTime);
      osc.stop(audioCtx.currentTime + 0.3);
    } catch (e) { /* sound is optional */ }
  }

  function visibleConvs() {
    let list;
    if (S.search.length >= 2 && S.searchRows) list = S.searchRows;
    else if (SERVER_TABS[S.tab] && S.tabRows) list = S.tabRows;
    else list = S.convs;
    if (S.tab === 'unread') list = list.filter((c) => c.unread > 0);
    else if (S.tab === 'reply') list = list.filter((c) => S.needsReply.has(c.id));
    else if (S.tab === 'escalated' || S.tab === 'resolved' || S.tab === 'blocked') list = list.filter((c) => c.status === S.tab);
    else if (S.tab === 'human') list = list.filter((c) => c.bot_paused && c.status !== 'blocked');
    else if (S.tab === 'mine') list = list.filter((c) => S.me && c.assigned_to === S.me.id);
    if (S.search && !(S.search.length >= 2 && S.searchRows)) {
      const q = S.search.toLowerCase();
      list = list.filter((c) => displayName(c).toLowerCase().includes(q) || c.phone_number.includes(q) || c.last_message.toLowerCase().includes(q));
    }
    return list;
  }

  function convTags(c) {
    const tags = [];
    if (c.status === 'blocked') tags.push(['red', 'Blocked']);
    else if (c.status === 'escalated') tags.push(['orange', 'Escalated']);
    else if (c.bot_paused) tags.push(['violet', 'Staff']);
    if (c.assigned_to) tags.push(['blue', c.assigned_to === (S.me && S.me.id) ? 'You' : teamName(c.assigned_to).split(' ')[0]]);
    return tags;
  }

  function renderList() {
    const list = visibleConvs();
    const showMore = S.hasMoreConvs && !S.search && S.tab === 'all';
    const sig = JSON.stringify([S.activeId, showMore, list.map((c) => [c.id, c.at, c.unread, c.status, c.bot_paused, c.last_message, c.contact_name, c.assigned_to])]);
    if (sig === S.listSig) return;
    S.listSig = sig;
    const box = $('convs');
    if (!list.length) {
      const empty = { mine: 'No chats are assigned to you.', unread: 'No unread chats.', reply: 'Nothing is waiting for a reply.', escalated: 'No escalated chats.', human: 'No chats are with staff right now.', resolved: 'No resolved chats.', blocked: 'No blocked contacts.' }[S.tab];
      box.replaceChildren(h('li', { class: 'list-empty', text: S.search ? 'No chats match that search.' : (empty || 'No chats yet.') }));
      return;
    }
    const items = list.map((c) => h('li', {},
      h('button', { class: `conv${c.unread ? ' conv--unread' : ''}`, type: 'button', 'data-id': c.id, 'aria-current': c.id === S.activeId ? 'true' : 'false' },
        avatar(c),
        h('span', { class: 'conv__body' },
          h('span', { class: 'conv__top' }, h('span', { class: 'conv__name', text: displayName(c) }), h('span', { class: 'conv__time', text: listTime(c.at) })),
          h('span', { class: 'conv__bottom' },
            h('span', { class: 'conv__preview', text: previewText(c.last_message) || 'No messages yet' }),
            h('span', { class: 'conv__tags' }, convTags(c).map(([tone, label]) => h('span', { class: `chip chip--${tone}`, text: label }))),
            c.unread ? h('span', { class: 'conv__unread', text: c.unread > 99 ? '99+' : String(c.unread), 'aria-label': `${c.unread} unread` }) : null)))));
    if (showMore) items.push(h('li', {}, h('button', { class: 'btn btn--sm more-btn', type: 'button', id: 'more-convs', text: 'Show older chats' })));
    box.replaceChildren(...items);
  }

  function renderTabs() {
    const unread = S.convs.filter((c) => c.unread > 0).length;
    const mine = S.me ? S.convs.filter((c) => c.assigned_to === S.me.id && c.status !== 'resolved' && c.status !== 'blocked').length : 0;
    const counts = { mine, unread, reply: S.stats ? S.stats.needs_reply : 0, escalated: S.stats ? S.stats.escalated : 0 };
    const box = $('tabs');
    const sig = JSON.stringify([S.tab, counts]);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren(...TABS.map(([key, label]) => h('button', { class: 'tab', type: 'button', role: 'tab', 'data-tab': key, 'aria-selected': S.tab === key ? 'true' : 'false' },
      label, counts[key] ? h('span', { class: 'tab__count', text: String(counts[key]) }) : null)));
  }

  async function setTab(tab) {
    if (!TABS.some(([k]) => k === tab)) return;
    S.tab = tab;
    S.tabRows = null;
    renderTabs();
    S.listSig = '';
    renderList();
    if (SERVER_TABS[tab]) {
      await loadTab(false);
      S.listSig = '';
      renderList();
    }
  }

  let searchTimer = 0;
  function onSearch(value) {
    S.search = value.trim();
    clearTimeout(searchTimer);
    S.listSig = '';
    if (S.search.length < 2) { S.searchRows = null; renderList(); return; }
    renderList();
    searchTimer = setTimeout(async () => {
      const q = S.search;
      try {
        const rows = (await api('GET', `/conversations?limit=100&q=${encodeURIComponent(q)}`)).map(mapConv);
        if (q === S.search) { S.searchRows = rows; S.listSig = ''; renderList(); }
      } catch (e) {
        // Local filtering already shows what is loaded.
      }
    }, 300);
  }

  // ───────────── Views (phone: one pane at a time, with the back button) ─────────────
  function setView(view, push) {
    const app = $('app');
    if (app.dataset.view === view) return;
    app.dataset.view = view;
    if (push && isNarrow()) history.pushState({ view }, '');
  }

  window.addEventListener('popstate', (e) => {
    const view = (e.state && e.state.view) || 'list';
    $('app').dataset.view = view;
    if (view !== 'detail' && isNarrow()) $('pane-detail').hidden = true;
    if (view === 'list') closePops();
  });

  function goBack() {
    if (history.state && history.state.view) history.back();
    else setView('list', false);
  }

  // ───────────── Open a chat ─────────────
  async function openConv(id) {
    const conv = findConv(id);
    if (!conv) return;
    if (S.activeId && S.activeId !== id) S.drafts.set(S.activeId, $('input').value);
    const switching = S.activeId !== id;
    S.activeId = id;
    S.active = { ...conv };
    if (switching) {
      S.msgs = new Map();
      S.order = [];
      S.nodes = new Map();
      S.pending = S.pending.filter((p) => p.convId === id);
      S.hasOlder = false;
      S.lastInbound = null;
      S.lastSeenId = null;
      S.firstUnreadId = null;
      S.unreadShown = false;
      S.newBelow = 0;
      cancelReply();
      closeFind();
      $('msg-list').dataset.loading = '1';
      $('msg-list').replaceChildren(h('div', { class: 'note' }, h('span', { class: 'note--plain', text: 'Loading messages…' })));
      $('input').value = S.drafts.get(id) || '';
      autosize();
    }
    $('chat-empty').hidden = true;
    $('chat-head').hidden = false;
    $('msgs').hidden = false;
    $('composer').hidden = false;
    renderHead();
    renderComposer();
    S.listSig = '';
    renderList();
    setView('chat', true);
    if (!isWide() && !isNarrow()) $('pane-detail').hidden = true;
    await fetchLatest(true);
    if (!coarse()) $('input').focus({ preventScroll: true });
    const url = new URL(window.location.href);
    url.searchParams.set('c', id);
    history.replaceState(history.state, '', url);
  }

  async function fetchLatest(initial) {
    const id = S.activeId;
    if (!id || S.busy.msgs) return;
    S.busy.msgs = true;
    try {
      const d = await api('GET', `/messages?conversation_id=${encodeURIComponent(id)}&format=2&limit=80`);
      if (id !== S.activeId) return;
      if (initial) {
        S.hasOlder = d.has_more;
        const firstUnread = (d.messages || []).find((m) => m.direction === 'inbound' && m.status === 'received');
        S.firstUnreadId = firstUnread ? firstUnread.id : null;
      }
      S.lastInbound = d.last_inbound_at;
      if (d.conversation) {
        Object.assign(S.active, { status: d.conversation.status || 'open', bot_paused: !!d.conversation.bot_paused, is_blocked: !!d.conversation.is_blocked, assigned_to: d.conversation.assigned_to || null, verified_id: d.conversation.last_verified_customer_id || '' });
        const listed = findConv(id);
        if (listed) Object.assign(listed, { status: S.active.status, bot_paused: S.active.bot_paused, is_blocked: S.active.is_blocked, assigned_to: S.active.assigned_to });
      }
      mergeMessages(d.messages || []);
      renderMessages(initial);
      renderHead();
      renderComposer();
      renderDetail();
      markRead();
    } catch (e) {
      if (initial) {
        delete $('msg-list').dataset.loading;
        $('msg-list').replaceChildren(h('div', { class: 'note' }, h('span', { text: e.status === 404 ? 'This chat no longer exists.' : e.message })));
      }
    } finally {
      S.busy.msgs = false;
    }
  }

  async function loadOlder() {
    const oldest = S.order[0];
    if (!oldest || !S.activeId) return;
    const btn = $('older-btn');
    btn.disabled = true;
    btn.textContent = 'Loading…';
    const id = S.activeId;
    try {
      const d = await api('GET', `/messages?conversation_id=${encodeURIComponent(id)}&format=2&limit=80&before=${encodeURIComponent(oldest.sent_at)}`);
      if (id !== S.activeId) return;
      const box = $('msgs');
      const before = box.scrollHeight;
      S.hasOlder = d.has_more;
      mergeMessages(d.messages || []);
      renderMessages(false, true);
      box.scrollTop += box.scrollHeight - before;
    } catch (e) {
      toast(e.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Show earlier messages';
    }
  }

  function mergeMessages(list) {
    for (const m of list) S.msgs.set(m.id, m);
    S.order = [...S.msgs.values()].sort((a, b) => (a.sent_at < b.sent_at ? -1 : a.sent_at > b.sent_at ? 1 : String(a.id) < String(b.id) ? -1 : 1));
  }

  async function markRead() {
    if (document.hidden || !S.activeId) return;
    const unread = S.order.some((m) => m.direction === 'inbound' && m.status === 'received');
    if (!unread) return;
    S.order.forEach((m) => { if (m.direction === 'inbound' && m.status === 'received') m.status = 'read'; });
    const conv = findConv(S.activeId);
    if (conv) { conv.unread = 0; S.unreadSeen.set(conv.id, 0); }
    S.listSig = '';
    renderList();
    renderTabs();
    try { await api('POST', '/mark-read', { conversation_id: S.activeId }); } catch (e) { /* next poll tries again */ }
  }

  // ───────────── Chat header, banners and composer state ─────────────
  function statusChip(c) {
    if (c.status === 'blocked') return ['red', 'Blocked'];
    if (c.status === 'escalated') return ['orange', 'Escalated'];
    if (c.status === 'missed') return ['red', 'Missed'];
    if (c.status === 'resolved') return ['grey', 'Resolved'];
    if (c.bot_paused) return ['violet', 'With staff'];
    return ['teal', 'Bot on'];
  }

  function replyWindow() {
    if (!S.lastInbound) return { open: false, never: true, left: 0 };
    const left = new Date(S.lastInbound).getTime() + DAY - Date.now();
    return { open: left > 0, never: false, left };
  }

  function renderHead() {
    const c = S.active;
    if (!c) return;
    $('head-avatar').replaceWith(Object.assign(avatar(c, 'sm'), { id: 'head-avatar' }));
    $('head-name').textContent = displayName(c);
    const [tone, label] = statusChip(c);
    const sub = c.channel === 'facebook' ? 'Facebook Messenger' : isHiddenNumber(c) ? 'Number hidden' : c.phone_number ? `+${String(c.phone_number).replace(/^\+/, '')}` : 'No number shared';
    $('head-sub').replaceChildren(...[h('span', { class: `chip chip--${tone}`, text: label }),
      c.assigned_to ? h('span', { class: 'chip chip--blue', text: c.assigned_to === (S.me && S.me.id) ? 'With you' : `With ${teamName(c.assigned_to).split(' ')[0]}` }) : null,
      h('span', { text: sub })].filter(Boolean));
    const rb = $('resolve-btn');
    rb.hidden = !S.canEdit || c.status === 'blocked';
    rb.replaceChildren(icon(c.status === 'resolved' ? 'undo' : 'check', 16), c.status === 'resolved' ? 'Reopen' : 'Resolve');
    $('detail-btn').setAttribute('aria-pressed', $('pane-detail').hidden ? 'false' : 'true');

    const banner = $('banner');
    let content = null;
    if (c.status === 'blocked') {
      const win = replyWindow();
      const canMeta = c.channel !== 'facebook' && !c.is_blocked && win.open;
      content = ['red', c.is_blocked
        ? 'Blocked on WhatsApp. Their messages do not reach us, and the bot and staff will not reply.'
        : 'Blocked here. The bot and staff will not reply. WhatsApp only blocks people who wrote in the last 24 hours, so any new message still arrives.',
      S.canEdit ? [canMeta ? h('button', { class: 'btn btn--sm', type: 'button', 'data-act': 'meta-block', text: 'Block on WhatsApp too' }) : null,
        h('button', { class: 'btn btn--sm', type: 'button', 'data-act': 'unblock', text: 'Unblock' })] : []];
    } else if (c.bot_paused) {
      content = ['violet', 'The bot is paused in this chat. Only staff replies go out.', S.canEdit ? [h('button', { class: 'btn btn--sm', type: 'button', 'data-act': 'bot-on', text: 'Turn the bot back on' })] : []];
    }
    if (content) {
      banner.className = `banner banner--${content[0]}`;
      banner.replaceChildren(icon(c.status === 'blocked' ? 'block' : 'bot', 18), h('span', { class: 'banner__text', text: content[1] }), ...content[2].filter(Boolean));
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function renderComposer() {
    const c = S.active;
    if (!c) return;
    const win = replyWindow();
    const closed = $('closed');
    let reason = '';
    if (!S.canEdit) reason = 'You can read this chat. Ask an admin for edit access to reply.';
    else if (!c.phone_number) reason = 'WhatsApp did not share this customer’s number or ID, so replies cannot be sent to this chat.';
    else if (c.status === 'blocked') reason = 'This contact is blocked, so messages cannot be sent.';
    else if (!win.open && S.order.length) {
      reason = win.never
        ? 'The customer has not written to us yet, so WhatsApp will not deliver a normal message.'
        : `The customer last wrote on ${fullTime(S.lastInbound)}. ${c.channel === 'facebook' ? 'Facebook' : 'WhatsApp'} only delivers replies within 24 hours of their last message, so this chat opens again when they write.`;
    }
    $('compose-row').hidden = !!reason || !$('voice').hidden;
    closed.hidden = !reason;
    if (reason) closed.replaceChildren(icon(c.status === 'blocked' ? 'block' : 'clock', 18), h('p', { text: reason }));
    const isFb = c.channel === 'facebook';
    $('attach-btn').hidden = isFb;
    $('mic-btn').hidden = isFb || !!$('input').value.trim();
    $('send-btn').hidden = !isFb && !$('input').value.trim();
    const hint = $('window-hint');
    if (!reason && win.open && win.left < 3 * 60 * 60 * 1000) {
      const mins = Math.max(1, Math.round(win.left / 60000));
      hint.className = 'composer__hint composer__hint--warn';
      hint.replaceChildren(icon('clock', 14), `Reply window closes in ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`}. After that, the customer has to write first.`);
      hint.hidden = false;
    } else if (!reason && c.assigned_to && S.me && c.assigned_to !== S.me.id) {
      hint.className = 'composer__hint';
      hint.replaceChildren(icon('user', 14), `${teamName(c.assigned_to)} is handling this chat. Check with them before replying.`);
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }
  }

  function canSend() {
    const c = S.active;
    return !!c && !!c.phone_number && S.canEdit && c.status !== 'blocked' && replyWindow().open;
  }

  // ───────────── Messages ─────────────
  function senderKey(m) {
    if (m.message_type === 'system') return 'system';
    return m.direction === 'outbound' ? `out-${m.sender_type || 'agent'}` : 'in';
  }

  function buildItems() {
    const items = [];
    let prev = null;
    let prevDay = '';
    const all = S.order.concat(S.pending.filter((p) => p.convId === S.activeId));
    for (const m of all) {
      const at = new Date(m.sent_at);
      const dayKey = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
      if (dayKey !== prevDay) {
        items.push({ key: `day-${dayKey}`, sig: dayLabel(at), make: () => h('div', { class: 'day' }, h('span', { text: dayLabel(at) })) });
        prevDay = dayKey;
        prev = null;
      }
      if (m.message_type === 'system') {
        items.push({ key: m.id, sig: m.content, make: () => h('div', { class: 'note', 'data-id': m.id }, h('span', { text: m.content || '' })) });
        prev = null;
        continue;
      }
      if (m.id === S.firstUnreadId) {
        items.push({ key: 'unread-divider', sig: 'u', make: () => h('div', { class: 'unread-line', id: 'unread-line' }, h('span', { text: 'New messages' })) });
        prev = null;
      }
      const first = !prev || senderKey(prev) !== senderKey(m) || new Date(m.sent_at) - new Date(prev.sent_at) > 5 * 60 * 1000;
      if (m.pending) {
        items.push({ key: m.id, sig: `${m.state}|${m.progress}|${m.error || ''}|${first}`, make: () => pendingEl(m, first) });
      } else {
        items.push({ key: m.id, sig: [m.status, m.is_deleted, m.media_url, m.content, first, m.confidence_score].join('|'), make: () => messageEl(m, first) });
      }
      prev = m;
    }
    return items;
  }

  function nearBottom() {
    const box = $('msgs');
    return box.scrollHeight - box.scrollTop - box.clientHeight < 140;
  }

  function keepPinned() {
    if (S.stick) $('msgs').scrollTop = $('msgs').scrollHeight;
  }

  function scrollBottom(smooth) {
    const box = $('msgs');
    box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    S.stick = true;
    S.newBelow = 0;
    $('jump').hidden = true;
  }

  function renderMessages(stick, keepPosition) {
    const box = $('msg-list');
    const wasBottom = nearBottom();
    const items = buildItems();
    const used = new Set();
    const nodes = items.map((it) => {
      used.add(it.key);
      const cached = S.nodes.get(it.key);
      if (cached && cached.sig === it.sig) return cached.el;
      const el = it.make();
      S.nodes.set(it.key, { sig: it.sig, el });
      return el;
    });
    if (box.dataset.loading) { delete box.dataset.loading; box.replaceChildren(); }
    nodes.forEach((node, i) => { if (box.children[i] !== node) box.insertBefore(node, box.children[i] || null); });
    while (box.children.length > nodes.length) box.lastElementChild.remove();
    for (const key of [...S.nodes.keys()]) if (!used.has(key)) S.nodes.delete(key);
    if (!S.order.length && !S.pending.some((p) => p.convId === S.activeId)) box.replaceChildren(h('div', { class: 'note' }, h('span', { text: 'No messages in this chat yet.' })));
    $('older-wrap').hidden = !S.hasOlder;

    const last = S.order[S.order.length - 1];
    const lastId = last ? last.id : null;
    const unreadLine = stick && S.firstUnreadId && document.getElementById('unread-line');
    if (unreadLine && !S.unreadShown) {
      S.unreadShown = true;
      unreadLine.scrollIntoView({ block: 'center' });
      S.stick = nearBottom();
    } else if (stick) {
      scrollBottom(false);
    } else if (!keepPosition && lastId !== S.lastSeenId) {
      const arrived = S.lastSeenId ? S.order.slice(S.order.findIndex((m) => m.id === S.lastSeenId) + 1) : [];
      if (wasBottom || arrived.every((m) => m.direction === 'outbound')) scrollBottom(true);
      else {
        S.newBelow += arrived.filter((m) => m.direction === 'inbound').length;
        $('jump').hidden = false;
        $('jump-count').hidden = !S.newBelow;
        $('jump-count').textContent = String(S.newBelow);
      }
    }
    S.lastSeenId = lastId;
    if (S.find.hits.length) runFind($('find-input').value, true);
  }

  function whoLabel(m) {
    if (m.direction !== 'outbound') return null;
    if (m.sender_type === 'bot') {
      const label = h('div', { class: 'bubble__who bubble__who--bot' }, icon('bot', 13), 'Bot');
      if (m.confidence_score !== null && m.confidence_score !== undefined) {
        const pct = Math.round(Number(m.confidence_score) * 100);
        const bar = h('span', { class: `conf conf--${pct >= 70 ? 'hi' : pct >= 50 ? 'mid' : 'lo'}`, title: `${pct}% sure of this answer` }, h('i'));
        bar.firstChild.style.width = `${pct}%`;
        label.append(bar);
      }
      return label;
    }
    return h('div', { class: 'bubble__who bubble__who--staff' }, icon('user', 13), 'Staff');
  }

  function quoteEl(m) {
    if (!m.reply_preview && !m.reply_sender) return null;
    return h('button', { class: 'quote', type: 'button', 'data-goto': m.reply_to_id || '' },
      h('div', { class: 'quote__who', text: m.reply_sender || 'Message' }),
      h('div', { class: 'quote__text', text: previewText(m.reply_preview) || 'Media' }));
  }

  function metaEl(m) {
    const meta = h('span', { class: 'meta', title: fullTime(m.sent_at) }, clock(m.sent_at));
    if (m.direction === 'outbound' && !m.is_deleted) {
      if (m.status === 'failed') meta.append(h('span', { class: 'meta__fail', text: 'Not delivered' }), icon('alert', 13));
      else meta.append(ticks(m.status));
    }
    return meta;
  }

  function docKind(name) {
    const ext = (String(name).split('.').pop() || '').toLowerCase();
    if (ext === 'pdf') return ['pdf', 'PDF'];
    if (['xls', 'xlsx', 'csv'].includes(ext)) return ['xls', ext.toUpperCase()];
    if (['doc', 'docx', 'txt', 'rtf'].includes(ext)) return ['doc', ext.toUpperCase()];
    return ['other', ext && ext.length <= 4 ? ext.toUpperCase() : 'FILE'];
  }

  function mediaEl(m) {
    const url = safeMedia(m.media_url);
    const type = m.message_type;
    const caption = type === 'document' ? String(m.content || '').split('\n').slice(1).join('\n').trim() : String(m.content || '').trim();
    const missingLabel = { image: 'Photo not saved', sticker: 'Sticker not saved', video: 'Video not saved', audio: 'Voice note not saved', document: 'File not saved' }[type] || 'File not saved';
    let main;
    if (!url) {
      const name = type === 'document' ? String(m.content || '').split('\n')[0] : '';
      main = h('div', { class: 'm-missing' }, icon(type === 'image' || type === 'sticker' || type === 'video' ? 'image' : type === 'audio' ? 'mic' : 'doc', 18), name ? `${name} (not saved)` : missingLabel);
    } else if (type === 'image' || type === 'sticker') {
      main = h('img', { class: type === 'sticker' ? 'm-sticker' : 'm-img', src: url, alt: caption || (m.direction === 'inbound' ? 'Photo from the customer' : 'Photo we sent'), loading: 'lazy', decoding: 'async', 'data-view': url, 'data-name': `photo-${String(m.id).slice(0, 8)}.jpg` });
      main.addEventListener('error', () => main.replaceWith(h('div', { class: 'm-missing' }, icon('image', 18), 'Photo could not load')), { once: true });
      main.addEventListener('load', keepPinned, { once: true });
    } else if (type === 'video') {
      main = h('video', { class: 'm-video', src: url, controls: true, preload: 'metadata', playsinline: true });
      main.addEventListener('loadedmetadata', keepPinned, { once: true });
    } else if (type === 'audio') {
      main = h('div', { class: 'm-audio' }, h('span', { class: 'm-audio__icon' }, icon('mic', 18)), h('audio', { src: url, controls: true, preload: 'none' }));
    } else {
      const name = String(m.content || 'document').split('\n')[0] || 'document';
      const [kind, label] = docKind(name);
      main = h('button', { class: 'm-doc', type: 'button', 'data-view': url, 'data-name': name },
        h('span', { class: `m-doc__icon m-doc__icon--${kind}`, text: label }),
        h('span', { class: 'min0' }, h('span', { class: 'm-doc__name', text: name }), h('span', { class: 'm-doc__sub', text: 'Open' })));
    }
    return { main, caption };
  }

  function messageEl(m, first) {
    const out = m.direction === 'outbound';
    const row = h('div', { class: `row row--${out ? 'out' : 'in'}${first ? ' row--first' : ''}`, 'data-id': m.id });
    if (m.message_type === 'reaction') {
      row.append(h('div', { class: 'bubble' }, h('span', { class: 'm-react', text: `Reacted ${m.content || ''}` }), metaEl(m)));
      return row;
    }
    const isMedia = ['image', 'sticker', 'video', 'audio', 'document'].includes(m.message_type);
    const bubble = h('div', { class: `bubble clearfix${isMedia && !m.is_deleted ? ' bubble--media' : ''}${m.is_deleted ? ' bubble--deleted' : ''}${m.status === 'failed' ? ' bubble--failed' : ''}`, 'data-msg': m.id });
    if (first) { const who = whoLabel(m); if (who) bubble.append(who); }
    if (m.is_deleted) {
      bubble.append(h('div', { class: 'text' }, 'Removed from the inbox', metaEl(m)));
    } else {
      if (m.is_forwarded) bubble.append(h('div', { class: 'bubble__fwd' }, icon('forward', 12), 'Forwarded'));
      const q = quoteEl(m);
      if (q) bubble.append(q);
      if (isMedia) {
        const { main, caption } = mediaEl(m);
        bubble.append(main);
        if (caption) bubble.append(h('div', { class: 'text' }, format(caption), metaEl(m)));
        else bubble.append(metaEl(m));
      } else {
        const text = String(m.content || '');
        const long = m.direction === 'outbound' && m.sender_type === 'bot' && (text.length > 360 || text.split('\n').length > 7);
        if (long) {
          bubble.append(h('div', { class: 'text text--fold' }, format(text)),
            h('button', { class: 'fold-btn', type: 'button', 'data-fold': '1', 'aria-expanded': 'false', text: 'Show more' }), metaEl(m));
          bubble.lastChild.classList.add('meta--end');
        } else {
          bubble.append(h('div', { class: 'text' }, format(text), metaEl(m)));
        }
      }
      bubble.append(h('button', { class: 'msg-menu', type: 'button', 'aria-label': 'Message options', 'data-menu': m.id }, icon('down', 16)));
    }
    row.append(bubble);
    return row;
  }

  function pendingEl(p, first) {
    const row = h('div', { class: `row row--out${first ? ' row--first' : ''}`, 'data-id': p.id });
    const bubble = h('div', { class: `bubble clearfix${p.kind !== 'text' ? ' bubble--media' : ''}${p.state === 'failed' ? ' bubble--failed' : ''}` });
    if (p.replyTo) bubble.append(h('div', { class: 'quote' }, h('div', { class: 'quote__who', text: p.replyTo.sender_label }), h('div', { class: 'quote__text', text: p.replyTo.content || 'Media' })));
    if (p.kind === 'text') {
      bubble.append(h('div', { class: 'text' }, format(p.text)));
    } else {
      const label = { image: 'Photo', video: 'Video', audio: 'Voice note', document: 'Document' }[p.kind];
      bubble.append(h('div', { class: 'pend' }, icon(p.kind === 'image' ? 'image' : p.kind === 'audio' ? 'mic' : 'doc', 18), h('span', { class: 'min0', text: `${label}: ${p.name}` })));
      if (p.state === 'sending') {
        const bar = h('div', { class: 'progress' }, h('i'));
        bar.firstChild.style.width = `${Math.round((p.progress || 0) * 100)}%`;
        bubble.append(bar);
      }
    }
    if (p.state === 'failed') {
      bubble.append(h('div', { class: 'pend__err', text: p.error || 'Not sent.' }),
        h('div', { class: 'pend__actions' },
          h('button', { class: 'btn btn--sm btn--ghost', type: 'button', 'data-pend': 'discard', 'data-pid': p.id, text: 'Discard' }),
          h('button', { class: 'btn btn--sm', type: 'button', 'data-pend': 'retry', 'data-pid': p.id, text: 'Try again' })));
    } else {
      bubble.append(h('span', { class: 'meta' }, p.kind === 'text' ? '' : `${Math.round((p.progress || 0) * 100)}%`, icon('clock', 13)));
    }
    row.append(bubble);
    return row;
  }

  // ───────────── Sending ─────────────
  function addPending(p) {
    p.id = `pending-${++pendingSeq}`;
    p.pending = true;
    p.convId = S.activeId;
    p.sent_at = new Date().toISOString();
    p.direction = 'outbound';
    p.state = 'sending';
    p.progress = 0;
    S.pending.push(p);
    renderMessages(true);
    return p;
  }

  function finishPending(p, saved) {
    S.pending = S.pending.filter((x) => x !== p);
    if (saved && saved.id && p.convId === S.activeId) mergeMessages([saved]);
    if (p.convId === S.activeId) renderMessages(true);
  }

  function failPending(p, error) {
    p.state = 'failed';
    p.error = error;
    if (p.convId === S.activeId) renderMessages(false, true);
  }

  async function sendText() {
    const input = $('input');
    const text = input.value.trim();
    if (!text || !canSend()) return;
    input.value = '';
    S.drafts.delete(S.activeId);
    autosize();
    renderComposer();
    const replyTo = S.replyTo;
    cancelReply();
    const p = addPending({ kind: 'text', text, replyTo });
    await deliverText(p);
    loadConvs();
  }

  async function deliverText(p) {
    p.state = 'sending';
    p.error = '';
    try {
      const d = await api('POST', '/send-text', { conversation_id: p.convId, text: p.text, reply_to: p.replyTo || undefined });
      finishPending(p, d.message);
    } catch (e) {
      failPending(p, e.message);
    }
  }

  async function deliverFile(p) {
    p.state = 'sending';
    p.error = '';
    p.progress = 0;
    renderMessages(false, true);
    const form = new FormData();
    form.append('file', p.file, p.name);
    form.append('conversation_id', p.convId);
    form.append('kind', p.kind);
    if (p.caption) form.append('caption', p.caption);
    if (p.replyTo) {
      if (p.replyTo.wa_message_id) form.append('reply_wa_id', p.replyTo.wa_message_id);
      form.append('reply_id', p.replyTo.id);
      form.append('reply_preview', p.replyTo.content || '');
      form.append('reply_sender', p.replyTo.sender_label || '');
    }
    let last = 0;
    try {
      const d = await upload(form, (f) => {
        p.progress = f;
        if (Date.now() - last > 150 && p.convId === S.activeId) { last = Date.now(); renderMessages(false, true); }
      });
      finishPending(p, d.message);
    } catch (e) {
      failPending(p, e.message);
    }
  }

  let sendingFiles = false;
  async function sendQueue(entries, caption) {
    const replyTo = entries.length ? S.replyTo : null;
    if (entries.length) cancelReply();
    const jobs = entries.filter((e) => !e.bad).map((e, i) => addPending({ kind: e.kind, file: e.file, name: e.file.name, caption: i === 0 ? caption : '', replyTo: i === 0 ? replyTo : null }));
    if (sendingFiles) return;
    sendingFiles = true;
    try {
      let next;
      while ((next = S.pending.find((p) => p.kind !== 'text' && p.state === 'sending' && !p.started))) {
        next.started = true;
        await deliverFile(next);
      }
    } finally {
      sendingFiles = false;
    }
    if (jobs.length) loadConvs();
  }

  // Photos must be JPG or PNG up to 5 MB; videos MP4 up to 16 MB. Anything else that WhatsApp
  // still takes goes as a document, so nothing is lost.
  async function toJpeg(file, maxSide) {
    const bitmap = await createImageBitmap(file);
    let scale = Math.min(1, (maxSide || 4096) / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 5; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', attempt < 2 ? 0.88 : 0.8));
      if (blob && blob.size <= LIMITS.image) {
        bitmap.close && bitmap.close();
        return new File([blob], `${(file.name || 'photo').replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' });
      }
      scale *= 0.75;
    }
    return null;
  }

  async function prepare(file) {
    const type = (file.type || '').split(';')[0].toLowerCase();
    const entry = { file, kind: 'document', note: '', tone: '' };
    if (type.startsWith('image/')) {
      if ((type === 'image/jpeg' || type === 'image/png') && file.size <= LIMITS.image) { entry.kind = 'image'; return entry; }
      try {
        const jpg = await toJpeg(file, file.size > LIMITS.image ? 2560 : 4096);
        if (jpg) {
          entry.file = jpg;
          entry.kind = 'image';
          entry.note = file.size > LIMITS.image ? 'Made smaller to fit WhatsApp’s 5 MB photo limit' : 'Changed to JPG, the photo format WhatsApp takes';
          return entry;
        }
      } catch (e) { /* not decodable here, e.g. HEIC on some browsers */ }
      entry.note = 'WhatsApp cannot show this photo format, so it goes as a file';
      entry.tone = 'warn';
    } else if (type === 'video/mp4' || type === 'video/3gpp') {
      if (file.size <= LIMITS.video) { entry.kind = 'video'; return entry; }
      entry.note = 'Over 16 MB, so it goes as a file';
      entry.tone = 'warn';
    } else if (type.startsWith('video/')) {
      entry.note = 'WhatsApp plays only MP4 videos, so this goes as a file';
      entry.tone = 'warn';
    } else if (AUDIO_TYPES.includes(type) && file.size <= LIMITS.audio) {
      entry.kind = 'audio';
      entry.note = 'Sent as an audio message';
      return entry;
    }
    if (entry.file.size > LIMITS.document) { entry.bad = true; entry.note = 'Too large. WhatsApp takes files up to 100 MB.'; entry.tone = 'bad'; }
    else if (!entry.file.size) { entry.bad = true; entry.note = 'This file is empty.'; entry.tone = 'bad'; }
    return entry;
  }

  let fileUrls = [];
  async function openFiles(fileList) {
    const files = [...fileList].slice(0, 10);
    if (!files.length || !S.active) return;
    if (!canSend()) { toast(S.active.status === 'blocked' ? 'This contact is blocked.' : 'Replies are closed in this chat right now.', true); return; }
    if (S.active.channel === 'facebook') { toast('Files cannot be sent to Facebook chats yet.', true); return; }
    if (fileList.length > 10) toast('Up to 10 files at a time. The first 10 are ready to send.');
    closePops();
    const entries = await Promise.all(files.map(prepare));
    fileUrls.forEach((u) => URL.revokeObjectURL(u));
    fileUrls = [];
    $('files-title').textContent = entries.length === 1 ? 'Send 1 file' : `Send ${entries.length} files`;
    $('files-list').replaceChildren(...entries.map((e) => {
      let thumb;
      if (e.kind === 'image') {
        const u = URL.createObjectURL(e.file);
        fileUrls.push(u);
        thumb = h('img', { class: 'file__thumb', src: u, alt: '' });
      } else {
        thumb = h('span', { class: 'file__thumb' }, icon(e.kind === 'video' ? 'image' : e.kind === 'audio' ? 'mic' : 'doc', 24));
      }
      return h('div', { class: 'file' }, thumb, h('div', { class: 'file__body' },
        h('div', { class: 'file__name', text: e.file.name }),
        h('div', { class: 'file__note', text: `${{ image: 'Photo', video: 'Video', audio: 'Audio', document: 'File' }[e.kind]} · ${size(e.file.size)}` }),
        e.note ? h('div', { class: `file__note${e.tone ? ' file__note--' + e.tone : ''}`, text: e.note }) : null));
    }));
    const okCount = entries.filter((e) => !e.bad).length;
    $('files-send').disabled = !okCount;
    $('files-send').textContent = okCount > 1 ? `Send ${okCount}` : 'Send';
    $('files-caption').value = '';
    $('dlg-files').returnValue = '';
    $('files-caption').hidden = !entries.some((e) => !e.bad && e.kind !== 'audio');
    S.pickQueue = entries;
    $('dlg-files').showModal();
  }

  // ───────────── Voice notes ─────────────
  function pickRecorderType() {
    const options = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4'];
    return options.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  }

  async function startVoice() {
    if (!canSend()) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) { toast('This browser cannot record voice notes.', true); return; }
    const type = pickRecorderType();
    if (!type) { toast('This browser cannot record in a format WhatsApp takes.', true); return; }
    try {
      S.recordStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      toast('Microphone access was not allowed. Turn it on in the browser or phone settings.', true);
      return;
    }
    S.recordChunks = [];
    S.recorder = new MediaRecorder(S.recordStream, { mimeType: type, audioBitsPerSecond: 32000 });
    S.recorder.addEventListener('dataavailable', (e) => { if (e.data.size) S.recordChunks.push(e.data); });
    S.recorder.start();
    S.recordStart = Date.now();
    $('compose-row').hidden = true;
    $('voice').hidden = false;
    $('voice-time').textContent = '0:00';
    S.recordTimer = setInterval(() => {
      const s = Math.floor((Date.now() - S.recordStart) / 1000);
      $('voice-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (s >= 600) finishVoice(true);
    }, 250);
  }

  function stopVoice() {
    clearInterval(S.recordTimer);
    $('voice').hidden = true;
    renderComposer();
    if (S.recordStream) S.recordStream.getTracks().forEach((t) => t.stop());
    S.recordStream = null;
  }

  function finishVoice(send) {
    const rec = S.recorder;
    if (!rec) return;
    S.recorder = null;
    const seconds = (Date.now() - S.recordStart) / 1000;
    rec.addEventListener('stop', async () => {
      const chunks = S.recordChunks;
      S.recordChunks = [];
      if (!send) return;
      if (seconds < 1) { toast('Hold on a little longer. That recording was too short.'); return; }
      const blob = new Blob(chunks, { type: rec.mimeType });
      let file;
      if (rec.mimeType.startsWith('audio/webm')) {
        const ogg = window.sdfOgg && window.sdfOgg.webmToOgg(await blob.arrayBuffer());
        if (!ogg) { toast('The recording could not be prepared for WhatsApp. Please try again.', true); return; }
        file = new File([ogg.bytes], 'voice-note.ogg', { type: 'audio/ogg' });
      } else if (rec.mimeType.startsWith('audio/ogg')) {
        file = new File([blob], 'voice-note.ogg', { type: 'audio/ogg' });
      } else {
        file = new File([blob], 'voice-note.m4a', { type: 'audio/mp4' });
      }
      sendQueue([{ file, kind: 'audio' }], '');
    }, { once: true });
    if (rec.state !== 'inactive') rec.stop();
    stopVoice();
  }

  // ───────────── Reply, quick replies, menus ─────────────
  function setReply(m) {
    const name = m.direction === 'outbound' ? (m.sender_type === 'bot' ? 'Bot' : 'Staff') : displayName(S.active);
    const content = m.message_type === 'text' ? m.content : previewText(`[${m.message_type}] ${m.message_type === 'document' ? String(m.content || '').split('\n')[0] : m.content || ''}`);
    S.replyTo = { id: m.id, wa_message_id: m.wa_message_id || undefined, content: String(content || '').slice(0, 200), sender_label: name };
    $('reply-who').textContent = `Replying to ${name}`;
    $('reply-text').textContent = S.replyTo.content || 'Media';
    $('reply-to').hidden = false;
    $('input').focus();
  }

  function cancelReply() {
    S.replyTo = null;
    $('reply-to').hidden = true;
  }

  function quickReplies() {
    try {
      const v = JSON.parse(localStorage.getItem('sdf_quick_replies') || 'null');
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string');
    } catch (e) { /* use the defaults */ }
    return DEFAULT_QUICK.slice();
  }

  function saveQuickReplies(list) {
    try { localStorage.setItem('sdf_quick_replies', JSON.stringify(list.slice(0, 50))); } catch (e) { /* storage full or off */ }
  }

  function renderQuickReplies() {
    const list = quickReplies();
    $('qr-list').replaceChildren(...(list.length ? list.map((t, i) => h('div', { class: 'qr-item' },
      h('button', { class: 'qr-item__use', type: 'button', 'data-qr': i, text: t }),
      h('button', { class: 'qr-item__del', type: 'button', 'data-qr-del': i, 'aria-label': 'Delete this quick reply' }, icon('trash', 16))))
      : [h('div', { class: 'small', text: 'No quick replies yet. Add one below.' })]));
  }

  const EMOJI = '😊 🙂 😀 😁 😂 🤣 😉 😍 🥰 😘 🙏 👍 👌 👏 🙌 💪 🤝 👋 ✌️ 🤞 ✅ ☑️ ❌ ⚠️ ❗ ❓ 💯 🔥 ⭐ ✨ 🎉 🎁 ❤️ 💙 💚 🧡 💛 🤍 📦 🚚 ✈️ 🚢 📅 ⏰ ⏳ 💰 💵 💳 🧾 📄 📎 📷 🎨 🧵 🪡 👕 👚 👖 🧥 🧢 🧦 👗 🏭 🇧🇩 🇬🇧 🇺🇸 🇪🇺'.split(' ');

  function insertAtCursor(text) {
    const input = $('input');
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = input.value.slice(0, start) + text + input.value.slice(end);
    const pos = start + text.length;
    input.setSelectionRange(pos, pos);
    input.dispatchEvent(new Event('input'));
    if (!coarse()) input.focus();
  }

  function closePops(except) {
    for (const id of ['attach-pop', 'qr-pop', 'more-pop', 'msg-pop', 'emoji-pop', 'settings-pop']) if (id !== except) $(id).hidden = true;
    $('attach-btn').setAttribute('aria-expanded', 'false');
    $('qr-btn').setAttribute('aria-expanded', 'false');
  }

  function placePop(pop, anchor) {
    S.popScroll = $('msgs').scrollTop;
    pop.classList.add('pop--float');
    pop.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const hgt = pop.offsetHeight;
    let left = Math.min(window.innerWidth - w - 8, Math.max(8, r.right - w));
    let top = r.bottom + 6;
    if (top + hgt > window.innerHeight - 8) top = Math.max(8, r.top - hgt - 6);
    left = Math.max(8, left);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function openSettings(anchor) {
    const items = [menuItem('toggle-sound', soundOn() ? 'Sound alerts: on' : 'Sound alerts: off', 'volume')];
    if (!isNative() && 'Notification' in window && Notification.permission !== 'granted') items.push(menuItem('enable-notify', Notification.permission === 'denied' ? 'Notifications are blocked in this browser' : 'Turn on notifications', 'bell'));
    if (installPrompt) items.push(menuItem('install', 'Install the app', 'download'));
    if (!coarse()) items.push(menuItem('shortcuts', 'Keyboard shortcuts', 'keyboard'));
    items.push(h('a', { class: 'pop__item', href: 'admin.html', role: 'menuitem' }, icon('grid', 18), 'Admin panel'), menuItem('signout', 'Sign out', 'logout', true));
    $('settings-pop').replaceChildren(...items);
    closePops('settings-pop');
    placePop($('settings-pop'), anchor);
  }

  function menuItem(act, label, iconName, danger) {
    return h('button', { class: `pop__item${danger ? ' pop__item--danger' : ''}`, type: 'button', role: 'menuitem', 'data-act': act }, icon(iconName, 18), label);
  }

  function openMoreMenu(anchor) {
    const c = S.active;
    if (!c) return;
    const items = [menuItem('find', 'Search in this chat', 'search'), menuItem('details', 'Chat details', 'info')];
    if (S.canEdit && c.status !== 'blocked') {
      items.push(c.status === 'resolved' ? menuItem('reopen', 'Reopen chat', 'undo') : menuItem('resolve', 'Mark as resolved', 'check'));
      if (c.status !== 'escalated') items.push(menuItem('escalate', 'Escalate to a manager', 'flag'));
      items.push(c.bot_paused ? menuItem('bot-on', 'Turn the bot back on', 'bot') : menuItem('bot-off', 'Pause the bot (staff replies only)', 'user'));
    }
    if (S.canEdit) items.push(c.status === 'blocked' ? menuItem('unblock', 'Unblock contact', 'block') : menuItem('block', 'Block contact', 'block', true));
    if (S.isAdmin) items.push(menuItem('delete-chat', 'Delete chat for good', 'trash', true));
    $('more-pop').replaceChildren(...items);
    closePops('more-pop');
    placePop($('more-pop'), anchor);
  }

  function openMessageMenu(id, anchor) {
    const m = S.msgs.get(id);
    if (!m || m.is_deleted || m.message_type === 'system') return;
    const items = [];
    if (canSend()) items.push(menuItem('m-reply', 'Reply', 'reply'));
    if (m.content && m.message_type === 'text') items.push(menuItem('m-copy', 'Copy text', 'copy'));
    const url = safeMedia(m.media_url);
    if (url) items.push(menuItem('m-open', 'Open', 'open'));
    if (S.canEdit && m.message_type !== 'reaction') items.push(menuItem('m-forward', 'Forward', 'forward'));
    if (S.canEdit) items.push(menuItem('m-remove', 'Remove from inbox', 'trash', true));
    if (!items.length) return;
    const pop = $('msg-pop');
    pop.dataset.id = id;
    pop.replaceChildren(...items);
    closePops('msg-pop');
    placePop(pop, anchor);
  }

  async function messageAction(act, id) {
    const m = S.msgs.get(id);
    closePops();
    if (!m) return;
    if (act === 'm-reply') setReply(m);
    else if (act === 'm-copy') {
      try { await navigator.clipboard.writeText(m.content || ''); toast('Copied'); } catch (e) { toast('Copy is not allowed here.', true); }
    } else if (act === 'm-open') openViewer(safeMedia(m.media_url), m.message_type === 'document' ? String(m.content || 'document').split('\n')[0] : `${m.message_type}-${String(m.id).slice(0, 8)}`);
    else if (act === 'm-forward') openForward(m);
    else if (act === 'm-remove') {
      const ok = await confirmBox({ title: 'Remove this message?', body: 'It disappears from this inbox for everyone on the team. The customer keeps their copy on WhatsApp.', ok: 'Remove', danger: true });
      if (!ok) return;
      try {
        await api('PATCH', '/message-delete', { message_id: id });
        m.is_deleted = true;
        renderMessages(false, true);
        toast('Message removed from the inbox');
      } catch (e) { toast(e.message, true); }
    }
  }

  function gotoMessage(id) {
    const node = id && document.querySelector(`#msg-list [data-id="${CSS.escape(id)}"]`);
    if (!node) { toast(S.hasOlder ? 'That message is further up. Show earlier messages first.' : 'That message is no longer in this chat.'); return; }
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    node.classList.add('row--flash');
    setTimeout(() => node.classList.remove('row--flash'), 1400);
  }

  // ───────────── Chat actions ─────────────
  function firstName() {
    return (S.me && (S.me.full_name || S.me.email || '').split(/[\s@]/)[0]) || 'staff';
  }

  async function note(text) {
    try { await api('POST', '/system-message', { conversation_id: S.activeId, text }); } catch (e) { /* the change itself already saved */ }
  }

  async function setStatus(status) {
    const id = S.activeId;
    try {
      await api('PATCH', '/conversation-status', { conversation_id: id, status });
      S.active.status = status;
      const listed = findConv(id);
      if (listed) listed.status = status;
      await note(status === 'resolved' ? `Marked as resolved by ${firstName()}.` : status === 'escalated' ? `Escalated by ${firstName()}.` : `Reopened by ${firstName()}.`);
      toast(status === 'resolved' ? 'Marked as resolved' : status === 'escalated' ? 'Escalated' : 'Chat reopened');
      refreshActive();
    } catch (e) { toast(e.message, true); }
  }

  async function setBot(on) {
    const id = S.activeId;
    try {
      await api('PATCH', '/conversation-bot-pause', { conversation_id: id, bot_paused: !on });
      S.active.bot_paused = !on;
      const listed = findConv(id);
      if (listed) listed.bot_paused = !on;
      await note(on ? `${firstName()} turned the bot back on.` : `${firstName()} paused the bot. Only staff replies go out.`);
      toast(on ? 'The bot is on again' : 'Bot paused. You are replying now.');
      refreshActive();
    } catch (e) { toast(e.message, true); }
  }

  async function setBlock(blocked, retryMeta) {
    const c = S.active;
    if (blocked && !retryMeta) {
      const win = replyWindow();
      const body = [h('p', { text: 'The bot and staff will stop replying, and nobody can send them a message until they are unblocked.' })];
      if (c.channel !== 'facebook') body.push(h('p', { text: win.open ? 'WhatsApp will also block their number, so their messages stop reaching us.' : 'They last wrote more than 24 hours ago, so WhatsApp cannot block the number itself. Any new message from them still arrives and is kept here.' }));
      const ok = await confirmBox({ title: `Block ${displayName(c)}?`, body, ok: 'Block', danger: true });
      if (!ok) return;
    }
    try {
      const d = await api('POST', '/conversation-block', { conversation_id: S.activeId, blocked });
      S.active.status = blocked ? 'blocked' : 'open';
      S.active.is_blocked = !!d.whatsapp_blocked;
      const listed = findConv(S.activeId);
      if (listed) Object.assign(listed, { status: S.active.status, is_blocked: S.active.is_blocked });
      const msg = !blocked ? 'Contact unblocked'
        : d.whatsapp === 'blocked' ? 'Blocked, on WhatsApp too'
          : d.whatsapp === 'outside_window' ? 'Blocked here. WhatsApp could not block the number (no message in 24 hours).'
            : d.whatsapp === 'failed' ? 'Blocked here. WhatsApp did not accept the block.' : 'Contact blocked';
      toast(msg, blocked && (d.whatsapp === 'failed'));
      refreshActive();
    } catch (e) { toast(e.message, true); }
  }

  async function deleteChat() {
    const c = S.active;
    const ok = await confirmBox({
      title: 'Delete this chat for good?',
      body: [h('p', { text: `Every message with ${displayName(c)} is erased from the inbox. This cannot be undone, and it is recorded in the activity log.` })],
      ok: 'Delete for good', danger: true, typed: 'DELETE',
    });
    if (!ok) return;
    try {
      await api('POST', '/conversation-delete', { conversation_id: S.activeId });
      S.convs = S.convs.filter((x) => x.id !== S.activeId);
      S.older = S.older.filter((x) => x.id !== S.activeId);
      if (S.tabRows) S.tabRows = S.tabRows.filter((x) => x.id !== S.activeId);
      closeChat();
      toast('Chat deleted');
    } catch (e) {
      toast(e.data && e.data.need_two_step ? 'Turn on two-step sign-in in the admin panel first.' : e.message, true);
    }
  }

  function closeChat() {
    S.activeId = null;
    S.active = null;
    $('chat-head').hidden = true;
    $('msgs').hidden = true;
    $('composer').hidden = true;
    $('banner').hidden = true;
    $('pane-detail').hidden = true;
    $('chat-empty').hidden = false;
    S.listSig = '';
    renderList();
    setView('list', false);
    const url = new URL(window.location.href);
    url.searchParams.delete('c');
    history.replaceState(null, '', url);
  }

  function refreshActive() {
    renderHead();
    renderComposer();
    renderDetail();
    S.listSig = '';
    renderList();
    fetchLatest(false);
  }

  async function act(name, anchor) {
    closePops();
    if (name === 'find') openFind();
    else if (name === 'details') toggleDetail(true);
    else if (name === 'resolve') setStatus('resolved');
    else if (name === 'reopen') setStatus('open');
    else if (name === 'escalate') setStatus('escalated');
    else if (name === 'bot-on') setBot(true);
    else if (name === 'bot-off') setBot(false);
    else if (name === 'block') setBlock(true);
    else if (name === 'meta-block') setBlock(true, true);
    else if (name === 'unblock') setBlock(false);
    else if (name === 'delete-chat') deleteChat();
    else if (name === 'copy-number') {
      try { await navigator.clipboard.writeText(`+${String(S.active.phone_number).replace(/^\+/, '')}`); toast('Number copied'); } catch (e) { toast('Copy is not allowed here.', true); }
    } else if (name === 'more' && anchor) openMoreMenu(anchor);
    else if (name === 'take') assign(S.me.id);
    else if (name === 'toggle-sound') { localStorage.setItem('sdf_inbox_sound', soundOn() ? 'off' : 'on'); toast(soundOn() ? 'Sound alerts on' : 'Sound alerts off'); if (soundOn()) playBeep(); }
    else if (name === 'enable-notify') {
      if (Notification.permission === 'denied') toast('Notifications are blocked. Allow them in the browser’s site settings, then reload.', true);
      else { await Notification.requestPermission(); setupPush(); }
    } else if (name === 'install' && installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; }
    else if (name === 'shortcuts') {
      confirmBox({ title: 'Keyboard shortcuts', ok: 'Done', body: [
        h('p', { text: 'Ctrl + K (or ⌘ + K): search chats' }),
        h('p', { text: 'Alt + ↑ or ↓: previous or next chat' }),
        h('p', { text: 'Enter: send · Shift + Enter: new line' }),
        h('p', { text: 'Esc: close a menu, search or reply' }),
      ] });
    } else if (name === 'signout') signOut();
  }

  // ───────────── Details pane ─────────────
  function toggleDetail(force) {
    const pane = $('pane-detail');
    const show = typeof force === 'boolean' ? force : pane.hidden;
    pane.hidden = !show;
    if (isWide()) { try { localStorage.setItem('sdf_inbox_details', show ? '1' : '0'); } catch (e) { /* optional */ } }
    if (show) {
      renderDetail();
      if (isNarrow()) setView('detail', true);
    } else if (isNarrow() && $('app').dataset.view === 'detail') {
      goBack();
    }
    $('detail-btn').setAttribute('aria-pressed', show ? 'true' : 'false');
  }

  function teamName(id) {
    const t = S.team.find((x) => x.id === id);
    return t ? t.name : 'A team member';
  }

  async function loadTeam() {
    try { S.team = await api('GET', '/team'); } catch (e) { S.team = []; }
  }

  // The details pane keeps one stable shell per chat, so typing a note is never interrupted by
  // the 3-second refresh; only the parts whose data changed are redrawn.
  function detailShell() {
    if (S.detailFor === S.activeId && $('d-main')) return;
    S.detailFor = S.activeId;
    S.detailSig = '';
    S.records = null;
    S.notes = null;
    const noteInput = h('textarea', { class: 'field note-input', id: 'note-input', rows: '2', maxlength: '2000', placeholder: 'Write a note for the team. The customer never sees it.', 'aria-label': 'Team note' });
    const noteForm = h('form', { class: 'note-form', id: 'note-form' }, noteInput, h('button', { class: 'btn btn--sm btn--primary', type: 'submit', text: 'Add note' }));
    $('detail-body').replaceChildren(
      h('div', { class: 'detail-stack', id: 'd-main' }),
      h('section', { id: 'd-records' }, h('div', { class: 'section-label', text: 'Customer records' }), h('div', { class: 'rec-list', id: 'rec-list' }, h('div', { class: 'small', text: 'Looking for their enquiries and forms…' }))),
      h('section', { id: 'd-notes' }, h('div', { class: 'section-label', text: 'Team notes' }), h('div', { class: 'notes', id: 'notes-list' }), S.canEdit ? noteForm : null),
      h('section', { id: 'd-actions' }));
    noteForm.addEventListener('submit', (e) => { e.preventDefault(); addNote(); });
    noteInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addNote(); } });
    loadContactRecords();
    loadNotes();
  }

  const REC_KIND = {
    enquiries: ['blue', 'Enquiry'], visits: ['violet', 'Factory visit'], jobs: ['amber', 'Job application'], complaints: ['red', 'Complaint'],
    ndas: ['teal', 'NDA'], agreements: ['teal', 'Agreement'], visitor_docs: ['violet', 'Visitor documents'],
  };

  async function loadContactRecords() {
    const c = S.active;
    const id = S.activeId;
    const box = $('rec-list');
    if (!c || !box) return;
    const phone = /^\+?\d{7,}$/.test(c.phone_number) ? c.phone_number : '';
    if (c.channel === 'facebook' || (!phone && !c.verified_id)) {
      box.replaceChildren(h('div', { class: 'small', text: c.channel === 'facebook' ? 'Facebook does not share a number, so records cannot be matched.' : 'No number to match records with.' }));
      return;
    }
    try {
      const q = new URLSearchParams();
      if (phone) q.set('phone', phone);
      if (c.verified_id) q.set('ref', c.verified_id);
      const res = await fetch(`${PANEL_API}/contact?${q}`, { headers: { Authorization: `Bearer ${localStorage.getItem('sdf_session_token')}` } });
      const data = await res.json().catch(() => ({}));
      if (id !== S.activeId) return;
      if (!res.ok) throw new Error(data.error || 'Records could not load.');
      S.records = data.records || [];
      renderRecords();
    } catch (e) {
      if (id === S.activeId) box.replaceChildren(h('div', { class: 'small', text: 'Records could not load. Try again later.' }));
    }
  }

  function renderRecords() {
    const box = $('rec-list');
    if (!box || !S.records) return;
    if (!S.records.length) {
      box.replaceChildren(h('div', { class: 'small', text: 'No enquiry, visit, NDA or other form matches this customer yet.' }));
      return;
    }
    const sorted = S.records.slice().sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    box.replaceChildren(...sorted.map((r) => {
      const [tone, label] = REC_KIND[r.resource] || ['grey', r.resource];
      const when = r.at && !isNaN(Date.parse(r.at)) ? new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      return h('a', { class: 'rec-card', href: `admin.html#${r.resource}/${encodeURIComponent(r.id)}`, target: '_blank', rel: 'noopener', title: 'Open in the admin panel' },
        h('span', { class: 'rec-card__top' }, h('span', { class: `chip chip--${tone}`, text: label }), h('span', { class: 'rec-card__ref', text: r.ref || '' })),
        h('span', { class: 'rec-card__title', text: r.title || '' }),
        r.sub ? h('span', { class: 'rec-card__sub', text: r.sub }) : null,
        h('span', { class: 'rec-card__foot' }, r.status ? h('span', { class: 'chip chip--grey', text: r.status }) : null, h('span', { text: when }), icon('open', 14)));
    }));
  }

  async function loadNotes() {
    const id = S.activeId;
    try {
      const notes = await api('GET', `/notes?conversation_id=${encodeURIComponent(id)}`);
      if (id !== S.activeId) return;
      S.notes = notes;
      renderNotes();
    } catch (e) {
      if (id === S.activeId && $('notes-list')) $('notes-list').replaceChildren(h('div', { class: 'small', text: 'Notes could not load.' }));
    }
  }

  function renderNotes() {
    const box = $('notes-list');
    if (!box || !S.notes) return;
    if (!S.notes.length) { box.replaceChildren(h('div', { class: 'small', text: 'No notes yet.' })); return; }
    box.replaceChildren(...S.notes.map((n) => h('div', { class: 'note-card' },
      h('div', { class: 'note-card__head' }, h('b', { text: n.staff_name || 'Staff' }), h('span', { text: fullTime(n.created_at) }),
        S.canEdit && S.me && (n.staff_id === S.me.id || S.me.role === 'admin') ? h('button', { class: 'icon-btn note-card__del', type: 'button', 'data-note-del': n.id, 'aria-label': 'Remove note' }, icon('trash', 14)) : null),
      h('div', { class: 'note-card__body text' }, format(n.body)))));
  }

  async function addNote() {
    const input = $('note-input');
    const text = input.value.trim();
    if (!text) return;
    input.disabled = true;
    try {
      const d = await api('POST', '/notes', { conversation_id: S.activeId, body: text });
      S.notes = (S.notes || []).concat(d.note);
      input.value = '';
      renderNotes();
    } catch (e) { toast(e.message, true); }
    input.disabled = false;
  }

  async function assign(staffId) {
    try {
      await api('POST', '/conversation-assign', { conversation_id: S.activeId, staff_id: staffId || null });
      S.active.assigned_to = staffId || null;
      const listed = findConv(S.activeId);
      if (listed) listed.assigned_to = staffId || null;
      toast(!staffId ? 'Assignment removed' : staffId === S.me.id ? 'This chat is yours now' : `Assigned to ${teamName(staffId)}`);
      refreshActive();
    } catch (e) { toast(e.message, true); }
  }

  function renderDetail() {
    const pane = $('pane-detail');
    const c = S.active;
    if (pane.hidden || !c) return;
    detailShell();
    const scores0 = S.order.filter((m) => m.sender_type === 'bot' && m.confidence_score !== null && m.confidence_score !== undefined).length;
    const media0 = S.order.filter((m) => m.media_url).length;
    const sig = JSON.stringify([c.id, c.status, c.bot_paused, c.is_blocked, c.assigned_to, c.at, S.lastInbound, scores0, media0, S.canEdit, S.team.length, Math.floor(Date.now() / 60000)]);
    if (sig === S.detailSig) return;
    S.detailSig = sig;
    const isFb = c.channel === 'facebook';
    const [tone, label] = statusChip(c);
    const body = [];
    body.push(h('div', { class: 'who' }, avatar(c, 'lg'), h('div', { class: 'who__name', text: displayName(c) }),
      isFb ? h('div', { class: 'who__num', text: 'Facebook Messenger' })
        : isHiddenNumber(c) ? h('div', { class: 'who__num', text: 'Number hidden by a WhatsApp username' })
        : !c.phone_number ? h('div', { class: 'who__num', text: 'WhatsApp did not share a number' })
        : h('div', { class: 'who__num' }, `+${String(c.phone_number).replace(/^\+/, '')}`, h('button', { class: 'icon-btn', type: 'button', 'data-act': 'copy-number', 'aria-label': 'Copy number', title: 'Copy number' }, icon('copy', 16))),
      h('span', { class: `chip chip--${tone}`, text: label })));

    const win = replyWindow();
    const facts = [
      ['Channel', isFb ? 'Facebook' : 'WhatsApp'],
      ['Country', isFb ? 'Not shared' : country(c.phone_number)],
      ['Last message', fullTime(c.at)],
      ['Customer last wrote', S.lastInbound ? fullTime(S.lastInbound) : 'Never'],
      ['Reply window', win.open ? `Open for ${Math.floor(win.left / 3600000)} h ${Math.round((win.left % 3600000) / 60000)} min` : 'Closed'],
      ['First contact', fullTime(c.created_at)],
    ];
    if (c.status === 'blocked') facts.push(['Blocked on WhatsApp', c.is_blocked ? 'Yes' : 'No, here only']);
    body.push(h('section', {}, h('div', { class: 'section-label', text: 'About' }), h('dl', { class: 'facts' }, facts.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v || '–' })]))));

    if (c.status !== 'blocked') {
      const sw = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': c.bot_paused ? 'false' : 'true', 'aria-label': 'Bot replies', 'data-act': c.bot_paused ? 'bot-on' : 'bot-off' });
      if (!S.canEdit) sw.disabled = true;
      body.push(h('div', { class: 'toggle-row' }, icon('bot', 22), h('div', { class: 'toggle-row__text' }, h('b', { text: 'Bot replies' }), h('span', { text: c.bot_paused ? 'Paused. Only staff replies go out.' : 'On. The bot answers when staff do not.' })), sw));
    }

    const scores = S.order.filter((m) => m.sender_type === 'bot' && m.confidence_score !== null && m.confidence_score !== undefined).map((m) => Number(m.confidence_score));
    if (scores.length) {
      const pct = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100);
      const meter = h('div', { class: 'meter' }, h('i'));
      meter.firstChild.style.width = `${pct}%`;
      meter.firstChild.style.background = pct >= 70 ? 'var(--accent)' : pct >= 50 ? 'var(--amber)' : 'var(--red)';
      body.push(h('section', {}, h('div', { class: 'section-label', text: 'Bot answers' }), h('div', { text: `${pct}% sure on average` }), meter,
        h('div', { class: 'small', text: pct >= 70 ? 'The bot handled this chat well.' : pct >= 50 ? 'Some answers were uncertain. Worth a look.' : 'The bot was often unsure. A person should take over.' })));
    }

    const photos = S.order.filter((m) => !m.is_deleted && (m.message_type === 'image' || m.message_type === 'sticker') && safeMedia(m.media_url)).slice(-9).reverse();
    if (photos.length) body.push(h('section', {}, h('div', { class: 'section-label', text: 'Photos in this chat' }), h('div', { class: 'gallery' }, photos.map((m) => h('button', { type: 'button', 'data-view': m.media_url, 'data-name': `photo-${String(m.id).slice(0, 8)}.jpg`, 'aria-label': 'Open photo' }, h('img', { src: m.media_url, alt: '', loading: 'lazy' }))))));
    const docs = S.order.filter((m) => !m.is_deleted && m.message_type === 'document' && safeMedia(m.media_url)).slice(-6).reverse();
    if (docs.length) body.push(h('section', {}, h('div', { class: 'section-label', text: 'Files in this chat' }), h('div', { class: 'doc-list' }, docs.map((m) => {
      const name = String(m.content || 'document').split('\n')[0];
      const [kind, lbl] = docKind(name);
      return h('button', { class: 'm-doc', type: 'button', 'data-view': m.media_url, 'data-name': name }, h('span', { class: `m-doc__icon m-doc__icon--${kind}`, text: lbl }), h('span', { class: 'min0' }, h('span', { class: 'm-doc__name', text: name }), h('span', { class: 'm-doc__sub', text: listTime(m.sent_at) })));
    }))));

    if (S.canEdit && S.team.length) {
      const select = h('select', { class: 'field', id: 'assign-select', 'aria-label': 'Who handles this chat' },
        h('option', { value: '', text: 'Nobody yet' }),
        ...S.team.map((t) => h('option', { value: t.id, text: t.id === (S.me && S.me.id) ? `${t.name} (you)` : t.name })));
      select.value = c.assigned_to || '';
      select.addEventListener('change', () => assign(select.value));
      const take = S.me && c.assigned_to !== S.me.id ? h('button', { class: 'btn btn--sm', type: 'button', 'data-act': 'take' }, icon('user', 16), 'Take this chat') : null;
      body.splice(2, 0, h('section', {}, h('div', { class: 'section-label', text: 'Handled by' }), h('div', { class: 'assign-row' }, select, take)));
    }

    const actionsBox = $('d-actions');
    actionsBox.replaceChildren();
    if (S.canEdit) {
      const actions = [];
      if (c.status !== 'blocked') {
        actions.push(c.status === 'resolved' ? h('button', { class: 'btn', type: 'button', 'data-act': 'reopen' }, icon('undo', 18), 'Reopen chat') : h('button', { class: 'btn', type: 'button', 'data-act': 'resolve' }, icon('check', 18), 'Mark as resolved'));
        if (c.status !== 'escalated') actions.push(h('button', { class: 'btn', type: 'button', 'data-act': 'escalate' }, icon('flag', 18), 'Escalate to a manager'));
        actions.push(h('button', { class: 'btn btn--danger', type: 'button', 'data-act': 'block' }, icon('block', 18), 'Block contact'));
      } else {
        actions.push(h('button', { class: 'btn', type: 'button', 'data-act': 'unblock' }, icon('block', 18), 'Unblock contact'));
      }
      if (S.isAdmin) actions.push(h('button', { class: 'btn btn--danger', type: 'button', 'data-act': 'delete-chat' }, icon('trash', 18), 'Delete chat for good'));
      actionsBox.append(h('div', { class: 'section-label', text: 'Actions' }), h('div', { class: 'actions' }, actions));
    }
    $('d-main').replaceChildren(...body);
  }

  // ───────────── Find in chat ─────────────
  function openFind() {
    $('find-bar').hidden = false;
    $('find-input').focus();
  }

  function closeFind() {
    $('find-bar').hidden = true;
    $('find-input').value = '';
    clearFind();
  }

  function clearFind() {
    document.querySelectorAll('#msg-list .row--flash').forEach((n) => n.classList.remove('row--flash'));
    S.find = { hits: [], index: -1 };
    $('find-count').textContent = '0/0';
  }

  function runFind(query, keep) {
    const q = String(query || '').trim().toLowerCase();
    const before = S.find.index;
    clearFind();
    if (!q) return;
    S.find.hits = [...document.querySelectorAll('#msg-list .row')].filter((row) => row.textContent.toLowerCase().includes(q));
    if (!S.find.hits.length) return;
    S.find.index = keep && before >= 0 ? Math.min(before, S.find.hits.length - 1) : S.find.hits.length - 1;
    showHit(!keep);
  }

  function showHit(scroll) {
    const row = S.find.hits[S.find.index];
    if (!row) return;
    S.find.hits.forEach((r) => r.classList.remove('row--flash'));
    row.classList.add('row--flash');
    if (scroll) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('find-count').textContent = `${S.find.index + 1}/${S.find.hits.length}`;
  }

  function stepFind(dir) {
    if (!S.find.hits.length) return;
    S.find.index = (S.find.index + dir + S.find.hits.length) % S.find.hits.length;
    showHit(true);
  }

  // ───────────── Viewer, forward and confirm dialogs ─────────────
  function openViewer(url, name) {
    if (!safeMedia(url)) return;
    const ext = (String(name || url).split('?')[0].split('.').pop() || '').toLowerCase();
    const msg = S.order.find((m) => m.media_url === url);
    const type = msg ? msg.message_type : '';
    const stage = $('viewer-stage');
    let content;
    if (type === 'image' || type === 'sticker' || IMAGE_EXT.includes(ext)) content = h('img', { src: url, alt: name || 'Photo' });
    else if (type === 'video' || ['mp4', '3gp', 'mov'].includes(ext)) content = h('video', { src: url, controls: true, autoplay: true, playsinline: true });
    else if (type === 'audio' || ['mp3', 'ogg', 'm4a', 'aac', 'amr', 'opus'].includes(ext)) content = h('audio', { src: url, controls: true, autoplay: true });
    else if (ext === 'pdf') content = h('iframe', { src: url, title: name || 'Document' });
    else if (OFFICE_EXT.includes(ext)) content = h('iframe', { src: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`, title: name || 'Document' });
    else content = h('div', { class: 'viewer__none' }, h('p', { text: 'This file cannot be previewed here.' }), h('p', { text: 'Use Download to open it on this device.' }));
    stage.replaceChildren(content);
    $('viewer-name').textContent = name || 'File';
    $('viewer-download').href = url;
    $('viewer-download').setAttribute('download', name || 'file');
    $('dlg-viewer').showModal();
  }

  function openForward(m) {
    S.fwdMessage = m;
    S.fwdTarget = null;
    $('fwd-search').value = '';
    $('fwd-send').disabled = true;
    renderForward('');
    $('dlg-forward').returnValue = '';
    $('dlg-forward').showModal();
  }

  function renderForward(q) {
    const query = q.trim().toLowerCase();
    const list = S.convs.filter((c) => c.channel !== 'facebook' && c.status !== 'blocked' && (!query || displayName(c).toLowerCase().includes(query) || c.phone_number.includes(query))).slice(0, 60);
    $('fwd-list').replaceChildren(...(list.length ? list.map((c) => h('button', { class: 'fwd-item', type: 'button', 'data-fwd': c.id, 'aria-pressed': S.fwdTarget === c.id ? 'true' : 'false' },
      avatar(c, 'sm'), h('span', { class: 'min0' }, h('span', { class: 'conv__name', text: displayName(c) }), h('span', { class: 'small', text: listTime(c.at) }))))
      : [h('div', { class: 'small', text: 'No WhatsApp chats match.' })]));
  }

  function confirmBox({ title, body, ok, danger, typed }) {
    return new Promise((resolve) => {
      const dlg = $('dlg-confirm');
      $('confirm-title').textContent = title;
      const parts = Array.isArray(body) ? body : [h('p', { text: body })];
      let input = null;
      if (typed) {
        input = h('input', { class: 'field typed', autocomplete: 'off', 'aria-label': `Type ${typed} to confirm`, placeholder: `Type ${typed}` });
        parts.push(h('label', { class: 'small', text: `Type ${typed} to confirm.` }), input);
      }
      $('confirm-body').replaceChildren(...parts);
      const okBtn = $('confirm-ok');
      okBtn.textContent = ok;
      okBtn.className = `btn ${danger ? 'btn--danger' : 'btn--primary'}`;
      okBtn.disabled = !!typed;
      if (input) input.addEventListener('input', () => { okBtn.disabled = input.value.trim() !== typed; });
      dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' && (!typed || (input && input.value.trim() === typed))), { once: true });
      dlg.returnValue = '';
      dlg.showModal();
      if (input) input.focus();
    });
  }

  // ───────────── Composer helpers ─────────────
  function autosize() {
    const el = $('input');
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  // ───────────── Push notifications and install ─────────────
  function urlBase64ToUint8Array(base64) {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
  }

  async function setupPush() {
    if (isNative()) {
      try {
        const FM = window.Capacitor.Plugins && window.Capacitor.Plugins.FirebaseMessaging;
        if (!FM) return;
        const perm = await FM.requestPermissions();
        if (perm.receive !== 'granted') { toast('Notifications are off for this app. Turn them on in phone settings.', true); return; }
        const result = await FM.getToken();
        if (result && result.token) await api('POST', '/fcm-register', { token: result.token });
        S.notifyOk = true;
      } catch (e) {
        toast('Notifications could not be turned on. Please reopen the app.', true);
      }
      return;
    }
    if (!('serviceWorker' in navigator)) return;
    let reg;
    try { reg = await navigator.serviceWorker.register('sw.js'); } catch (e) { return; }
    if (!('Notification' in window) || !('PushManager' in window)) return;
    if (Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch (e) { return; }
    }
    S.notifyOk = Notification.permission === 'granted';
    if (!S.notifyOk) return;
    try {
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
      await api('POST', '/push-subscribe', { subscription: sub.toJSON() });
    } catch (e) {
      // The inbox still beeps while open.
    }
  }

  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
  });

  // ───────────── Events ─────────────
  function wire() {
    document.querySelectorAll('[data-icon]').forEach((el) => el.prepend(icon(el.dataset.icon, Number(el.dataset.size) || 20)));


    $('kpis').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
    $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
    $('search').addEventListener('input', (e) => onSearch(e.target.value));
    $('convs').addEventListener('click', (e) => {
      if (e.target.closest('#more-convs')) { loadOlderConvs(e.target.closest('#more-convs')); return; }
      const b = e.target.closest('[data-id]');
      if (b) openConv(b.dataset.id);
    });

    $('back-btn').addEventListener('click', goBack);
    $('who-btn').addEventListener('click', () => toggleDetail(true));
    $('detail-btn').addEventListener('click', () => toggleDetail());
    $('detail-close').addEventListener('click', () => toggleDetail(false));
    $('resolve-btn').addEventListener('click', () => setStatus(S.active.status === 'resolved' ? 'open' : 'resolved'));
    $('more-btn').addEventListener('click', (e) => { e.stopPropagation(); if ($('more-pop').hidden) openMoreMenu(e.currentTarget); else closePops(); });
    $('find-btn').addEventListener('click', () => ($('find-bar').hidden ? openFind() : closeFind()));
    $('find-input').addEventListener('input', (e) => runFind(e.target.value));
    $('find-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? 1 : -1); } if (e.key === 'Escape') closeFind(); });
    $('find-prev').addEventListener('click', () => stepFind(-1));
    $('find-next').addEventListener('click', () => stepFind(1));
    $('find-close').addEventListener('click', closeFind);

    document.addEventListener('click', (e) => {
      const actBtn = e.target.closest('[data-act]');
      if (actBtn) {
        const pop = actBtn.closest('#msg-pop');
        if (pop) { messageAction(actBtn.dataset.act, pop.dataset.id); return; }
        act(actBtn.dataset.act, actBtn);
        return;
      }
      const view = e.target.closest('[data-view]');
      if (view) { openViewer(view.dataset.view, view.dataset.name); return; }
      if (!e.target.closest('.pop') && !e.target.closest('#attach-btn') && !e.target.closest('#qr-btn') && !e.target.closest('#emoji-btn')) closePops();
    });

    const msgs = $('msgs');
    msgs.addEventListener('click', (e) => {
      const menuBtn = e.target.closest('[data-menu]');
      if (menuBtn) { e.stopPropagation(); openMessageMenu(menuBtn.dataset.menu, menuBtn); return; }
      const fold = e.target.closest('[data-fold]');
      if (fold) {
        const text = fold.previousElementSibling;
        const open = text.classList.toggle('text--open');
        fold.textContent = open ? 'Show less' : 'Show more';
        fold.setAttribute('aria-expanded', open ? 'true' : 'false');
        return;
      }
      const goto = e.target.closest('[data-goto]');
      if (goto) { gotoMessage(goto.dataset.goto); return; }
      const pend = e.target.closest('[data-pend]');
      if (pend) {
        const p = S.pending.find((x) => x.id === pend.dataset.pid);
        if (!p) return;
        if (pend.dataset.pend === 'discard') { S.pending = S.pending.filter((x) => x !== p); renderMessages(false, true); }
        else if (p.kind === 'text') deliverText(p);
        else { p.started = false; p.state = 'sending'; sendQueue([], ''); }
      }
    });
    $('detail-body').addEventListener('click', async (e) => {
      const del = e.target.closest('[data-note-del]');
      if (!del) return;
      const ok = await confirmBox({ title: 'Remove this note?', body: 'It disappears for the whole team. The activity log keeps a record that it was removed.', ok: 'Remove', danger: true });
      if (!ok) return;
      try {
        await api('POST', '/note-delete', { id: del.dataset.noteDel });
        S.notes = (S.notes || []).filter((n) => n.id !== del.dataset.noteDel);
        renderNotes();
      } catch (err) { toast(err.message, true); }
    });
    msgs.addEventListener('contextmenu', (e) => {
      const bubble = e.target.closest('[data-msg]');
      if (!bubble || e.target.closest('a, video, audio')) return;
      e.preventDefault();
      openMessageMenu(bubble.dataset.msg, bubble);
    });
    msgs.addEventListener('scroll', () => {
      S.stick = nearBottom();
      if (S.stick) { S.newBelow = 0; $('jump').hidden = true; }
      else if ($('jump').hidden && msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight > 600) { $('jump').hidden = false; $('jump-count').hidden = true; }
      if (Math.abs(msgs.scrollTop - S.popScroll) > 80) closePops();
    }, { passive: true });
    // Swipe a message to the right to reply, as in WhatsApp.
    let swipe = null;
    msgs.addEventListener('touchstart', (e) => {
      const bubble = e.target.closest('[data-msg]');
      if (!bubble || e.touches.length !== 1 || !canSend()) { swipe = null; return; }
      swipe = { bubble, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, locked: false };
    }, { passive: true });
    msgs.addEventListener('touchmove', (e) => {
      if (!swipe) return;
      const dx = e.touches[0].clientX - swipe.x;
      const dy = e.touches[0].clientY - swipe.y;
      if (!swipe.locked) {
        if (Math.abs(dy) > 12) { swipe = null; return; }
        if (dx > 12) swipe.locked = true; else return;
      }
      swipe.dx = Math.max(0, Math.min(80, dx));
      swipe.bubble.style.transform = `translateX(${swipe.dx}px)`;
      swipe.bubble.classList.toggle('bubble--swipe', swipe.dx >= 56);
    }, { passive: true });
    const endSwipe = () => {
      if (!swipe) return;
      const { bubble, dx } = swipe;
      bubble.style.transform = '';
      bubble.classList.remove('bubble--swipe');
      swipe = null;
      if (dx >= 56) { const m = S.msgs.get(bubble.dataset.msg); if (m) setReply(m); }
    };
    msgs.addEventListener('touchend', endSwipe);
    msgs.addEventListener('touchcancel', endSwipe);
    $('older-btn').addEventListener('click', loadOlder);
    $('jump').addEventListener('click', () => scrollBottom(true));

    const input = $('input');
    input.addEventListener('input', () => { autosize(); S.drafts.set(S.activeId, input.value); $('mic-btn').hidden = S.active.channel === 'facebook' || !!input.value.trim(); $('send-btn').hidden = !(input.value.trim() || S.active.channel === 'facebook'); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !coarse() && !e.isComposing) { e.preventDefault(); sendText(); }
      if (e.key === 'Escape' && S.replyTo) cancelReply();
    });
    input.addEventListener('paste', (e) => {
      const files = e.clipboardData && [...e.clipboardData.files];
      if (files && files.length) { e.preventDefault(); openFiles(files); }
    });
    $('send-btn').addEventListener('click', sendText);
    $('mic-btn').addEventListener('click', startVoice);
    $('voice-cancel').addEventListener('click', () => finishVoice(false));
    $('voice-send').addEventListener('click', () => finishVoice(true));
    $('reply-cancel').addEventListener('click', cancelReply);

    $('attach-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('attach-pop');
      const show = pop.hidden;
      closePops();
      pop.hidden = !show;
      $('attach-btn').setAttribute('aria-expanded', show ? 'true' : 'false');
    });
    $('attach-pop').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (!b) return;
      closePops();
      $({ media: 'pick-media', camera: 'pick-camera', doc: 'pick-doc' }[b.dataset.pick]).click();
    });
    for (const id of ['pick-media', 'pick-camera', 'pick-doc']) {
      $(id).addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; openFiles(files); });
    }
    $('qr-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('qr-pop');
      const show = pop.hidden;
      closePops();
      if (show) renderQuickReplies();
      pop.hidden = !show;
      $('qr-btn').setAttribute('aria-expanded', show ? 'true' : 'false');
    });
    $('emoji-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('emoji-pop');
      const show = pop.hidden;
      closePops();
      if (show && !pop.childElementCount) pop.replaceChildren(...EMOJI.map((em) => h('button', { class: 'emoji', type: 'button', 'data-emoji': em, 'aria-label': em, text: em })));
      pop.hidden = !show;
    });
    $('emoji-pop').addEventListener('click', (e) => { const b = e.target.closest('[data-emoji]'); if (b) insertAtCursor(b.dataset.emoji); });
    $('settings-btn').addEventListener('click', (e) => { e.stopPropagation(); if ($('settings-pop').hidden) openSettings(e.currentTarget); else closePops(); });
    $('qr-list').addEventListener('click', (e) => {
      const del = e.target.closest('[data-qr-del]');
      if (del) { const list = quickReplies(); list.splice(Number(del.dataset.qrDel), 1); saveQuickReplies(list); renderQuickReplies(); return; }
      const use = e.target.closest('[data-qr]');
      if (!use) return;
      const text = quickReplies()[Number(use.dataset.qr)];
      if (text === undefined) return;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      closePops();
      input.focus();
    });
    $('qr-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('qr-new').value.trim();
      if (!text) return;
      const list = quickReplies();
      list.push(text);
      saveQuickReplies(list);
      $('qr-new').value = '';
      renderQuickReplies();
    });

    const chat = $('pane-chat');
    let dragDepth = 0;
    chat.addEventListener('dragenter', (e) => { if (S.active && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dragDepth++; $('drop').hidden = false; } });
    chat.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop').hidden = true; });
    chat.addEventListener('dragover', (e) => { if (S.active) e.preventDefault(); });
    chat.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      $('drop').hidden = true;
      if (e.dataTransfer && e.dataTransfer.files.length) openFiles(e.dataTransfer.files);
    });

    $('dlg-files').addEventListener('close', () => {
      const dlg = $('dlg-files');
      const entries = S.pickQueue;
      S.pickQueue = [];
      if (dlg.returnValue === 'send' && entries.length) sendQueue(entries, $('files-caption').value.trim());
      fileUrls.forEach((u) => URL.revokeObjectURL(u));
      fileUrls = [];
    });
    $('fwd-search').addEventListener('input', (e) => renderForward(e.target.value));
    $('fwd-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    $('files-caption').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); if (!$('files-send').disabled) $('dlg-files').close('send'); }
    });
    $('fwd-list').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fwd]');
      if (!b) return;
      S.fwdTarget = b.dataset.fwd;
      $('fwd-send').disabled = false;
      renderForward($('fwd-search').value);
    });
    $('dlg-forward').addEventListener('close', async () => {
      if ($('dlg-forward').returnValue !== 'send' || !S.fwdTarget || !S.fwdMessage) return;
      const target = S.fwdTarget;
      try {
        await api('POST', '/forward', { message_id: S.fwdMessage.id, target_conversation_id: target });
        const t = findConv(target);
        toast(`Forwarded to ${displayName(t)}`);
        if (target === S.activeId) fetchLatest(false);
        loadConvs();
      } catch (e) { toast(e.message, true); }
    });
    $('viewer-close').addEventListener('click', () => $('dlg-viewer').close());
    $('dlg-viewer').addEventListener('close', () => $('viewer-stage').replaceChildren());
    $('dlg-viewer').addEventListener('click', (e) => { if (e.target === $('dlg-viewer')) $('dlg-viewer').close(); });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isNarrow()) setView('list', false);
        $('search').focus();
        $('search').select();
        return;
      }
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const list = visibleConvs();
        if (!list.length) return;
        e.preventDefault();
        const at = list.findIndex((c) => c.id === S.activeId);
        const next = list[Math.max(0, Math.min(list.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next && next.id !== S.activeId) openConv(next.id);
        return;
      }
      if (e.key === 'Escape') {
        if (['more-pop', 'msg-pop', 'attach-pop', 'qr-pop', 'emoji-pop', 'settings-pop'].some((id) => !$(id).hidden)) closePops();
        else if (!$('find-bar').hidden) closeFind();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { loadConvs(); loadStats(); if (S.activeId) fetchLatest(false); }
    });
    window.addEventListener('online', () => { loadConvs(); if (S.activeId) fetchLatest(false); });
    window.addEventListener('resize', () => { if (isWide() && S.active && localStorage.getItem('sdf_inbox_details') === '1') { $('pane-detail').hidden = false; renderDetail(); } });
  }

  // ───────────── Start ─────────────
  async function start() {
    wire();
    try {
      const me = await api('GET', '/me');
      S.me = me;
      S.canEdit = me.role === 'admin' || (me.permissions && me.permissions.whatsapp === 'edit');
      S.isAdmin = me.role === 'admin' && !!me.totp_enabled;
      await loadTeam();
      localStorage.setItem('sdf_user', JSON.stringify({ email: me.email, full_name: me.full_name, role: me.role, permissions: me.permissions, must_change_password: me.must_change_password }));
      if (me.role !== 'admin' && !(me.permissions && me.permissions.whatsapp)) { window.location.replace('admin.html'); return; }
    } catch (e) {
      if (e.status === 401 || e.status === 403) return;
      $('boot').replaceChildren(h('p', { text: e.message }), h('button', { class: 'btn', type: 'button', text: 'Try again', onclick: () => window.location.reload() }));
      return;
    }
    renderTabs();
    await loadConvs();
    loadStats();
    $('boot').hidden = true;
    $('app').hidden = false;
    if (isWide() && localStorage.getItem('sdf_inbox_details') === '1') $('pane-detail').hidden = false;

    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab) setTab(tab === 'bot' ? 'all' : tab);
    const open = params.get('c');
    if (open) {
      if (!findConv(open)) {
        try {
          const d = await api('GET', `/messages?conversation_id=${encodeURIComponent(open)}&format=2&limit=1`);
          if (d.conversation) S.convs.push(mapConv(d.conversation));
        } catch (e) { /* the chat may have been deleted */ }
      }
      if (findConv(open)) openConv(open);
    }

    setInterval(() => { if (!document.hidden) loadConvs(); }, 4000);
    setInterval(() => { if (!document.hidden && S.activeId) fetchLatest(false); }, 3000);
    setInterval(() => { if (!document.hidden) loadStats(); }, 20000);
    setInterval(() => { if (S.active && !document.hidden) renderComposer(); }, 60000);
    setupPush();
  }

  start();
})();
