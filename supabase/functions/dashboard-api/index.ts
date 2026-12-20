import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import bcrypt from "https://esm.sh/bcryptjs@2.4.3";


const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WA_ACCESS_TOKEN      = Deno.env.get("WA_ACCESS_TOKEN")!;
const WA_PHONE_NUMBER_ID   = Deno.env.get("WA_PHONE_NUMBER_ID")!;
const SESSION_SECRET       = Deno.env.get("SESSION_SECRET")!;
const ALLOWED_ORIGIN       = Deno.env.get("ALLOWED_ORIGIN") || "*";
const SESSION_TTL_MS       = 30 * 24 * 60 * 60 * 1000; // 30 days — installed-app-style persistent login
// Meta retired Graph API v19 on 21 May 2026. Keep every Graph API call on one supported version.
const GRAPH = "https://graph.facebook.com/v25.0";
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS_PER_EMAIL = 5;
const LOGIN_MAX_FAILS_PER_IP = 20;
// WhatsApp's own size limits per media type.
const MEDIA_LIMITS: Record<string, number> = { image: 5 * 1024 * 1024, video: 16 * 1024 * 1024, audio: 16 * 1024 * 1024, document: 100 * 1024 * 1024 };

// Cloudflare D1 — the website's contact/inquiry form writes leads here directly (a separate
// system from WhatsApp). We read/update it via Cloudflare's REST API for D1, since a Deno/
// Supabase function can't connect to D1 the way a Cloudflare Worker would.
const CF_API_TOKEN   = Deno.env.get("CF_API_TOKEN") || "";
const CF_ACCOUNT_ID  = Deno.env.get("CF_ACCOUNT_ID") || "";
const CF_DATABASE_ID = Deno.env.get("CF_DATABASE_ID") || "";

const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// ───────────────────────── CORS ─────────────────────────
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS_HEADERS } });
}

function dbError(error: { message?: string }): Response {
  console.error("database error:", error?.message);
  return json({ error: "Something went wrong. Please try again." }, 500);
}

// ───────────────────────── Signed session tokens (HMAC-SHA256, no JWT lib needed) ─────────────────────────
function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s: string): string {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return atob(padded);
}
async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return b64url(new Uint8Array(sig));
}
async function createSessionToken(payload: Record<string, unknown>): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify({ ...payload, exp: Date.now() + SESSION_TTL_MS })));
  const sig = await hmac(body);
  return `${body}.${sig}`;
}
async function verifySessionToken(token: string): Promise<Record<string, unknown> | null> {
  const [body, sig] = (token || "").split(".");
  if (!body || !sig) return null;
  const expected = await hmac(body);
  // constant-time-ish comparison
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const payload = JSON.parse(b64urlDecode(body));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

type Level = "view" | "edit";
interface Agent {
  id: string;
  email: string;
  role: string;
  full_name: string;
  permissions: Record<string, Level>;
  must_change_password: boolean;
  totp_enabled: boolean;
}

// Every section of the admin panel. Admins have edit on all of them.
const SECTIONS = ["whatsapp", "enquiries", "nda", "agreements", "complaints", "meetings", "jobs", "suppliers"] as const;
type Section = (typeof SECTIONS)[number];

function cleanPermissions(input: unknown): Record<string, Level> {
  const out: Record<string, Level> = {};
  if (!input || typeof input !== "object") return out;
  for (const section of SECTIONS) {
    const level = (input as Record<string, unknown>)[section];
    if (level === "view" || level === "edit") out[section] = level;
  }
  return out;
}

function can(agent: Agent, section: Section, level: Level): boolean {
  if (agent.role === "admin") return true;
  const has = agent.permissions[section];
  return level === "view" ? has === "view" || has === "edit" : has === "edit";
}

// The token carries the staff id and a session version. Deactivating someone, resetting their
// password or pressing "sign out everywhere" changes the version, so old tokens stop working at once.
async function requireAuth(req: Request): Promise<Agent | null> {
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  const payload = await verifySessionToken(token);
  if (!payload?.uid || typeof payload.sv !== "number") return null;
  const { data: staff } = await sb
    .from("staff_users")
    .select("id, email, role, full_name, status, permissions, must_change_password, session_version, totp_enabled")
    .eq("id", String(payload.uid))
    .maybeSingle();
  if (!staff || staff.status !== "active" || staff.session_version !== payload.sv) return null;
  return {
    id: staff.id,
    email: staff.email,
    role: staff.role,
    full_name: staff.full_name,
    permissions: cleanPermissions(staff.permissions),
    must_change_password: !!staff.must_change_password,
    totp_enabled: !!staff.totp_enabled,
  };
}

// ───────────────────────── Login (bcrypt only — no fallback/backdoor) ─────────────────────────
function clientIp(req: Request): string {
  return (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64);
}

async function loginLocked(email: string, ip: string): Promise<boolean> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS).toISOString();
  const fails = () => sb.from("staff_login_attempts").select("id", { count: "exact", head: true }).eq("ok", false).gte("created_at", since);
  const [byEmail, byIp] = await Promise.all([
    fails().eq("email", email),
    ip ? fails().eq("ip", ip) : Promise.resolve({ count: 0 }),
  ]);
  return (byEmail.count ?? 0) >= LOGIN_MAX_FAILS_PER_EMAIL || (byIp.count ?? 0) >= LOGIN_MAX_FAILS_PER_IP;
}

// Built once per cold start, so a login for an unknown email takes as long as a real one.
let dummyHash = "";
function timingHash(): string {
  if (!dummyHash) dummyHash = bcrypt.hashSync(crypto.randomUUID(), 10);
  return dummyHash;
}

async function handleLogin(req: Request): Promise<Response> {
  let body: { email?: string; password?: string; code?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const email = (body.email || "").trim().toLowerCase().slice(0, 254);
  const password = (body.password || "").slice(0, 200);
  const code = (body.code || "").replace(/[\s-]/g, "").slice(0, 20);
  if (!email || !password) return json({ error: "Email and password are required" }, 400);

  const ip = clientIp(req);
  if (await loginLocked(email, ip)) {
    return json({ error: "Too many sign-in attempts. Please wait 15 minutes and try again." }, 429);
  }

  const { data: user } = await sb
    .from("staff_users")
    .select("id, email, full_name, role, password_hash, status, must_change_password, session_version, totp_enabled, totp_secret, totp_last_step, backup_codes")
    .eq("email", email)
    .eq("status", "active")
    .maybeSingle();

  // Same message and similar timing whether the email exists or not, so staff emails can't be guessed.
  const matches = bcrypt.compareSync(password, user?.password_hash || timingHash());
  const valid = matches && !!user?.password_hash;
  if (!valid || !user) {
    await sb.from("staff_login_attempts").insert({ email, ip: ip || null, ok: false });
    await audit(null, "login_failed", email, {}, ip);
    return json({ error: "Incorrect email or password." }, 401);
  }

  if (user.totp_enabled) {
    if (!code) return json({ need_code: true });
    const step = await checkTotp(user.totp_secret || "", code, user.totp_last_step || 0);
    let backupUsed = false;
    if (step === null) {
      const codes: string[] = Array.isArray(user.backup_codes) ? user.backup_codes : [];
      const index = codes.findIndex((hash) => bcrypt.compareSync(code.toUpperCase(), hash));
      if (index === -1) {
        await sb.from("staff_login_attempts").insert({ email, ip: ip || null, ok: false });
        await audit(null, "login_failed_code", email, {}, ip);
        return json({ error: "That code is not right. Try the newest code in your authenticator app." }, 401);
      }
      codes.splice(index, 1);
      await sb.from("staff_users").update({ backup_codes: codes }).eq("id", user.id);
      backupUsed = true;
    } else {
      await sb.from("staff_users").update({ totp_last_step: step }).eq("id", user.id);
    }
    if (backupUsed) await audit({ id: user.id, email: user.email }, "backup_code_used", user.email, {}, ip);
  }

  await sb.from("staff_login_attempts").insert({ email, ip: ip || null, ok: true });
  await sb.from("staff_users").update({ last_login_at: new Date().toISOString() }).eq("id", user.id);
  await audit({ id: user.id, email: user.email }, "login", user.email, {}, ip);
  const token = await createSessionToken({ uid: user.id, sv: user.session_version });
  return json({
    token,
    user: {
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      must_change_password: !!user.must_change_password,
    },
  });
}

// ───────────────────────── Conversations ─────────────────────────
async function handleGetConversations(url: URL): Promise<Response> {
  const limit  = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "100") || 100, 1), 100);
  const offset = Math.max(parseInt(url.searchParams.get("offset") || "0") || 0, 0);
  // strip characters that would break the PostgREST filter syntax
  const q = (url.searchParams.get("q") || "").replace(/[%,()*\\]/g, " ").trim().slice(0, 60);

  let query = sb
    .from("wa_conversations")
    .select("*")
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (q) query = query.or(`contact_name.ilike.%${q}%,phone_number.ilike.%${q}%,last_message.ilike.%${q}%`);
  // Tab filters, so a tab shows every matching chat and not only those among the newest 100.
  const status = url.searchParams.get("status") || "";
  if (["open", "escalated", "missed", "resolved", "blocked"].includes(status)) query = query.eq("status", status);
  if (url.searchParams.get("human") === "1") query = query.eq("bot_paused", true).neq("status", "blocked");

  const { data, error } = await query.range(offset, offset + limit - 1);
  if (error) return dbError(error);
  const rows = (data || []) as Record<string, unknown>[];

  // Unread = customer messages not yet opened in the inbox (the webhook stores them as "received").
  if (rows.length) {
    const { data: unread } = await sb.from("wa_messages").select("conversation_id")
      .in("conversation_id", rows.map((r) => r.id as string))
      .eq("direction", "inbound").eq("status", "received").limit(5000);
    const counts = new Map<string, number>();
    for (const m of (unread || []) as { conversation_id: string }[]) counts.set(m.conversation_id, (counts.get(m.conversation_id) || 0) + 1);
    for (const r of rows) r.unread_count = counts.get(r.id as string) || 0;
  }
  return json(rows);
}

// Real counts straight from the DB (not limited by the 100-row conversation list).
// "Today" = since midnight in Bangladesh time (UTC+6).
async function handleStats(): Promise<Response> {
  const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
  const nowDhaka = new Date(Date.now() + DHAKA_OFFSET_MS);
  const startOfTodayUtc = new Date(Date.UTC(nowDhaka.getUTCFullYear(), nowDhaka.getUTCMonth(), nowDhaka.getUTCDate()) - DHAKA_OFFSET_MS).toISOString();

  const count = async (q: any) => { const { count } = await q; return count || 0; };
  const conv = () => sb.from("wa_conversations").select("id", { count: "exact", head: true });

  const [total, active, escalated, missed, todayIn, todayOut] = await Promise.all([
    count(conv()),
    count(conv().in("status", ["bot", "open", "active"]).gte("last_message_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())),
    count(conv().eq("status", "escalated")),
    count(conv().eq("status", "missed")),
    count(sb.from("wa_messages").select("id", { count: "exact", head: true }).eq("direction", "inbound").gte("sent_at", startOfTodayUtc)),
    count(sb.from("wa_messages").select("id", { count: "exact", head: true }).eq("direction", "outbound").gte("sent_at", startOfTodayUtc)),
  ]);

  // distinct customers who wrote today
  const { data: rows } = await sb.from("wa_messages").select("conversation_id").eq("direction", "inbound").gte("sent_at", startOfTodayUtc).limit(5000);
  const todayCustomers = new Set((rows || []).map((r: any) => r.conversation_id)).size;

  // "Needs reply" = chats (last 7 days) whose most recent message is from the customer,
  // i.e. nobody (bot or human) has answered it yet. Resolved/blocked chats are ignored.
  let needsReplyIds: string[] = [];
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: recent } = await sb.from("wa_messages")
      .select("conversation_id, direction, sent_at")
      .neq("message_type", "system")
      .gte("sent_at", since)
      .order("sent_at", { ascending: false })
      .limit(5000);
    const latest = new Map<string, string>();
    for (const m of (recent || []) as any[]) if (!latest.has(m.conversation_id)) latest.set(m.conversation_id, m.direction);
    const candidates = [...latest.entries()].filter(([, d]) => d === "inbound").map(([id]) => id).slice(0, 200);
    if (candidates.length) {
      const { data: convs } = await sb.from("wa_conversations").select("id, status").in("id", candidates);
      needsReplyIds = (convs || []).filter((c: any) => c.status !== "resolved" && c.status !== "blocked").map((c: any) => c.id);
    }
  } catch (e) { console.error("needs-reply calc failed:", e); }

  return json({
    total, active, escalated, missed,
    today_inbound: todayIn, today_outbound: todayOut, today_customers: todayCustomers,
    needs_reply: needsReplyIds.length, needs_reply_ids: needsReplyIds,
  });
}

async function handleConversationStatus(req: Request): Promise<Response> {
  let body: { conversation_id?: string; status?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const { conversation_id, status } = body;
  const ALLOWED = ["open", "bot", "escalated", "missed", "resolved", "blocked"];
  if (!conversation_id || !status || !ALLOWED.includes(status)) return json({ error: "Invalid conversation_id or status" }, 400);
  if (status === "blocked") return await setBlocked(conversation_id, true);
  const { data: conv } = await sb.from("wa_conversations").select("status").eq("id", conversation_id).maybeSingle();
  if (!conv) return json({ error: "Conversation not found" }, 404);
  if (conv.status === "blocked") return json({ error: "This contact is blocked. Unblock them first." }, 409);
  const { error } = await sb.from("wa_conversations").update({ status }).eq("id", conversation_id);
  if (error) return dbError(error);
  return json({ ok: true });
}

// ───────────────────────── Team: who handles a chat, and notes between staff ─────────────────────────
const shortName = (a: { full_name?: string | null; email?: string | null }) =>
  (a.full_name || String(a.email || "").split("@")[0] || "Staff").trim().slice(0, 60);

// Staff who can work in the inbox, for the "Assign to" list. Names only, no emails.
async function handleTeam(): Promise<Response> {
  const { data, error } = await sb.from("staff_users").select("id, full_name, email, role, status, permissions").eq("status", "active");
  if (error) return dbError(error);
  const team = (data || [])
    .filter((u: any) => u.role === "admin" || cleanPermissions(u.permissions).whatsapp === "edit")
    .map((u: any) => ({ id: u.id, name: shortName(u) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return json(team);
}

async function handleAssign(req: Request, agent: Agent): Promise<Response> {
  let body: { conversation_id?: string; staff_id?: string | null };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.conversation_id) return json({ error: "conversation_id is required" }, 400);
  let name = "";
  if (body.staff_id) {
    const { data: u } = await sb.from("staff_users").select("id, full_name, email, role, status, permissions").eq("id", body.staff_id).maybeSingle();
    if (!u || u.status !== "active" || (u.role !== "admin" && cleanPermissions(u.permissions).whatsapp !== "edit")) {
      return json({ error: "That person cannot reply in the inbox." }, 400);
    }
    name = shortName(u);
  }
  const { data: conv } = await sb.from("wa_conversations").select("id, assigned_to").eq("id", body.conversation_id).maybeSingle();
  if (!conv) return json({ error: "Conversation not found" }, 404);
  if ((conv.assigned_to || null) === (body.staff_id || null)) return json({ ok: true, unchanged: true });
  const { error } = await sb.from("wa_conversations")
    .update({ assigned_to: body.staff_id || null, assigned_at: body.staff_id ? new Date().toISOString() : null })
    .eq("id", body.conversation_id);
  if (error) return dbError(error);
  const me = shortName(agent);
  const text = !body.staff_id ? `${me} removed the assignment.` : body.staff_id === agent.id ? `${me} took this chat.` : `${me} assigned this chat to ${name}.`;
  await sb.from("wa_messages").insert({
    conversation_id: body.conversation_id, direction: "outbound", content: text,
    message_type: "system", sender_type: "system", status: "sent", sent_at: new Date().toISOString(),
  });
  return json({ ok: true, assigned_to: body.staff_id || null, name });
}

async function handleGetNotes(url: URL): Promise<Response> {
  const id = url.searchParams.get("conversation_id");
  if (!id) return json({ error: "conversation_id is required" }, 400);
  const { data, error } = await sb.from("wa_notes").select("id, staff_id, staff_name, body, created_at")
    .eq("conversation_id", id).is("deleted_at", null).order("created_at", { ascending: true }).limit(200);
  if (error) return dbError(error);
  return json(data || []);
}

async function handleAddNote(req: Request, agent: Agent): Promise<Response> {
  let body: { conversation_id?: string; body?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const text = String(body.body || "").trim();
  if (!body.conversation_id || !text) return json({ error: "Write a note first." }, 400);
  if (text.length > 2000) return json({ error: "Notes can be at most 2,000 characters." }, 400);
  const { data: conv } = await sb.from("wa_conversations").select("id").eq("id", body.conversation_id).maybeSingle();
  if (!conv) return json({ error: "Conversation not found" }, 404);
  const { data, error } = await sb.from("wa_notes")
    .insert({ conversation_id: body.conversation_id, staff_id: agent.id, staff_name: shortName(agent), body: text })
    .select("id, staff_id, staff_name, body, created_at").single();
  if (error) return dbError(error);
  return json({ ok: true, note: data });
}

// Notes are removed from view, not erased, so the activity log still makes sense.
async function handleDeleteNote(req: Request, agent: Agent): Promise<Response> {
  let body: { id?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.id) return json({ error: "id is required" }, 400);
  const { data: note } = await sb.from("wa_notes").select("id, staff_id, deleted_at").eq("id", body.id).maybeSingle();
  if (!note || note.deleted_at) return json({ error: "Note not found" }, 404);
  if (note.staff_id !== agent.id && agent.role !== "admin") return json({ error: "Only the person who wrote a note, or an admin, can remove it." }, 403);
  const { error } = await sb.from("wa_notes").update({ deleted_at: new Date().toISOString() }).eq("id", body.id);
  if (error) return dbError(error);
  return json({ ok: true });
}

// ───────────────────────── Block and unblock ─────────────────────────
// Blocking always stops the bot and every staff reply here. For WhatsApp it also asks Meta to
// block the number, which stops their messages reaching us at all. Meta only allows that for
// someone who wrote in the last 24 hours, so outside that window the block is ours alone and
// their messages still arrive and are kept (the bot and staff stay silent).
async function handleBlock(req: Request): Promise<Response> {
  let body: { conversation_id?: string; blocked?: boolean };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.conversation_id || typeof body.blocked !== "boolean") return json({ error: "conversation_id and blocked (true or false) are required" }, 400);
  return await setBlocked(body.conversation_id, body.blocked);
}

async function setBlocked(conversationId: string, blocked: boolean): Promise<Response> {
  const { data: conv } = await sb.from("wa_conversations").select("id, phone_number, channel, status, is_blocked").eq("id", conversationId).maybeSingle();
  if (!conv) return json({ error: "Conversation not found" }, 404);
  const onWhatsApp = conv.channel !== "facebook" && !!conv.phone_number;
  const wasBlocked = conv.status === "blocked";
  const wasMetaBlocked = !!conv.is_blocked;

  let meta = "not_whatsapp";
  if (onWhatsApp && (blocked ? !conv.is_blocked : conv.is_blocked)) {
    try {
      const res = await fetch(`${GRAPH}/${WA_PHONE_NUMBER_ID}/block_users`, {
        method: blocked ? "POST" : "DELETE",
        headers: { Authorization: `Bearer ${WA_ACCESS_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", block_users: [{ user: conv.phone_number }] }),
      });
      const data = await res.json().catch(() => ({}));
      const failed = data?.block_users?.failed_users || data?.error?.error_data?.details?.failed_users || [];
      const detail = JSON.stringify(data?.error || failed || "");
      if (res.ok && !failed.length) meta = blocked ? "blocked" : "unblocked";
      else if (blocked && /24 hours|re-engagement/i.test(detail)) meta = "outside_window";
      else { meta = "failed"; console.error("block_users failed:", res.status, detail.slice(0, 300)); }
    } catch (e) {
      meta = "failed";
      console.error("block_users error:", e);
    }
  } else if (onWhatsApp) {
    meta = blocked ? "blocked" : "unblocked";
  }

  const metaBlocked = blocked ? meta === "blocked" : meta === "failed" ? wasMetaBlocked : false;
  const update: Record<string, unknown> = { is_blocked: metaBlocked };
  if (blocked) update.status = "blocked";
  else if (wasBlocked) update.status = "open";
  const { error } = await sb.from("wa_conversations").update(update).eq("id", conversationId);
  if (error) return dbError(error);
  // Older duplicate chats of the same number must not stay open behind the blocked one.
  if (conv.phone_number) {
    const others: Record<string, unknown> = { is_blocked: metaBlocked };
    if (blocked) others.status = "blocked";
    let q = sb.from("wa_conversations").update(others).eq("phone_number", conv.phone_number).neq("id", conversationId);
    if (!blocked) q = q.eq("status", "blocked");
    if (blocked || wasBlocked) await q;
    if (!blocked) await sb.from("wa_conversations").update({ status: "open" }).eq("phone_number", conv.phone_number).eq("status", "blocked");
  }

  const note = blocked
    ? meta === "blocked" ? "Contact blocked. WhatsApp will not deliver their messages, and the bot and staff will not reply."
      : meta === "outside_window" ? "Contact blocked here. The bot and staff will not reply. WhatsApp could not block the number itself because they have not written in the last 24 hours, so any new message still arrives."
      : meta === "failed" ? "Contact blocked here. The bot and staff will not reply. WhatsApp did not accept the block, so any new message still arrives."
      : "Contact blocked. The bot and staff will not reply."
    : "Contact unblocked. The bot and staff can reply again.";
  // A note only when something changed: blocked or unblocked here, or WhatsApp newly accepted a block.
  if (blocked !== wasBlocked || (blocked && metaBlocked && !wasMetaBlocked)) {
    await sb.from("wa_messages").insert({
      conversation_id: conversationId, direction: "outbound", content: note,
      message_type: "system", sender_type: "system", status: "sent", sent_at: new Date().toISOString(),
    });
  }
  return json({ ok: true, blocked, whatsapp: meta, whatsapp_blocked: metaBlocked });
}

// A WhatsApp address is a phone number or, for someone who uses a WhatsApp username and hides their
// number, a business-scoped user ID such as "US.1349...". Meta takes the first in `to`, the second in `recipient`.
function waAddress(address: string): Record<string, string> {
  return /^\+?\d+$/.test(address) ? { to: address } : { recipient: address };
}
const NO_ADDRESS = "WhatsApp did not share this customer's number or ID, so replies cannot be sent to this chat.";

// Sending to a blocked contact is refused here, not just hidden in the inbox.
function blockedReply(conv: { status?: string } | null): Response | null {
  return conv?.status === "blocked" ? json({ error: "This contact is blocked. Unblock them to send a message." }, 409) : null;
}

// Plain reasons for the Graph API errors staff actually meet when sending.
function graphError(data: any, fallback: string): string {
  const code = Number(data?.error?.code || 0);
  const reasons: Record<number, string> = {
    131047: "More than 24 hours have passed since the customer's last message. WhatsApp only allows an approved template now, so ask them to message us first.",
    131062: "WhatsApp does not allow this kind of message to someone who hides their number.",
    131026: "WhatsApp could not deliver this. The number may not use WhatsApp, or their app may be too old.",
    131051: "WhatsApp does not support this kind of message.",
    131052: "WhatsApp could not download the file. Please try again.",
    131053: "WhatsApp could not use this file. Check that it is a JPG or PNG photo, an MP4 video, or a normal document.",
    131056: "Too many messages to this number in a short time. Wait a minute and try again.",
    131048: "WhatsApp is limiting messages from our number for now. Try again later.",
    130429: "WhatsApp is busy. Try again in a moment.",
    131049: "WhatsApp chose not to deliver this message to keep the customer's experience good. Try again later.",
    131031: "Our WhatsApp account is locked. Tell the admin.",
    190: "The WhatsApp connection needs to be renewed. Tell the admin.",
    368: "Our WhatsApp number is temporarily restricted. Tell the admin.",
    100: "WhatsApp refused the message details. Please try again.",
  };
  return reasons[code] || data?.error?.error_user_msg || data?.error?.message || fallback;
}

// "Push to human" toggle — when ON, the whatsapp-webhook function stops generating/sending any
// AI auto-reply for this conversation (customer messages still arrive and are logged), so an
// agent can reply manually from the dashboard. Toggle OFF to hand it back to the bot.
// (messenger-webhook checks the same bot_paused flag for Facebook chats.)
async function handleBotPauseToggle(req: Request): Promise<Response> {
  let body: { conversation_id?: string; bot_paused?: boolean };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.conversation_id || typeof body.bot_paused !== "boolean") return json({ error: "conversation_id and bot_paused (boolean) are required" }, 400);
  const { error } = await sb.from("wa_conversations").update({ bot_paused: body.bot_paused }).eq("id", body.conversation_id);
  if (error) return dbError(error);
  return json({ ok: true });
}

// ───────────────────────── Cloudflare D1 (website inquiry form leads) ─────────────────────────
async function d1Query(sql: string, params: unknown[] = []): Promise<{ results: Record<string, unknown>[] } | { error: string }> {
  if (!CF_API_TOKEN || !CF_ACCOUNT_ID || !CF_DATABASE_ID) return { error: "Cloudflare D1 secrets are not configured" };
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${CF_DATABASE_ID}/query`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${CF_API_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ sql, params }),
      },
    );
    const data = await res.json();
    if (!res.ok || !data.success) {
      console.error("D1 query error:", JSON.stringify(data));
      return { error: data?.errors?.[0]?.message || "D1 query failed" };
    }
    return { results: data?.result?.[0]?.results || [] };
  } catch (e) {
    console.error("D1 query exception:", e);
    return { error: String(e) };
  }
}

async function handleGetInquiries(): Promise<Response> {
  const result = await d1Query("SELECT * FROM inquiries ORDER BY submitted_at DESC LIMIT 200");
  if ("error" in result) return json({ error: "Website enquiries could not be loaded. Please try again." }, 500);
  return json(result.results);
}

async function handleUpdateInquiryStatus(req: Request): Promise<Response> {
  let body: { id?: number; status?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const ALLOWED = ["pending", "contacted", "quoted", "won", "lost", "spam"];
  if (!body.id || !body.status || !ALLOWED.includes(body.status)) return json({ error: "Invalid id or status" }, 400);
  const result = await d1Query("UPDATE inquiries SET status = ? WHERE id = ?", [body.status, body.id]);
  if ("error" in result) return json({ error: "Website enquiries could not be loaded. Please try again." }, 500);
  return json({ ok: true });
}

// Permanently delete a conversation and all of its messages. Irreversible — the frontend
// should confirm with the user before calling this.
async function handleDeleteConversation(req: Request): Promise<Response> {
  let body: { conversation_id?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.conversation_id) return json({ error: "conversation_id is required" }, 400);

  const { error: msgErr } = await sb.from("wa_messages").delete().eq("conversation_id", body.conversation_id);
  if (msgErr) return dbError(msgErr);

  const { error: convErr } = await sb.from("wa_conversations").delete().eq("id", body.conversation_id);
  if (convErr) return dbError(convErr);

  return json({ ok: true });
}

// ───────────────────────── Push notification subscriptions ─────────────────────────
// The dashboard subscribes each logged-in device to Web Push (browser handles the actual
// subscription; we just store the resulting endpoint+keys here). whatsapp-webhook reads this
// table to send a push notification whenever a new customer message arrives.
async function handlePushSubscribe(req: Request, agent: { email: string }): Promise<Response> {
  let body: { subscription?: { endpoint: string; keys: { p256dh: string; auth: string } } };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const sub = body.subscription;
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return json({ error: "Invalid subscription object" }, 400);

  const { error } = await sb.from("push_subscriptions").upsert({
    staff_email: agent.email,
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
  }, { onConflict: "endpoint" });
  if (error) return dbError(error);
  return json({ ok: true });
}

async function handlePushUnsubscribe(req: Request): Promise<Response> {
  let body: { endpoint?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.endpoint) return json({ error: "endpoint is required" }, 400);
  const { error } = await sb.from("push_subscriptions").delete().eq("endpoint", body.endpoint);
  if (error) return dbError(error);
  return json({ ok: true });
}

// FCM token registration — used by the native Capacitor app (Web Push doesn't work in its
// WebView, so it registers a Firebase Cloud Messaging token here instead).
async function handleFcmRegister(req: Request, agent: { email: string }): Promise<Response> {
  let body: { token?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.token) return json({ error: "token is required" }, 400);

  const { error } = await sb.from("fcm_tokens").upsert({
    staff_email: agent.email,
    token: body.token,
  }, { onConflict: "token" });
  if (error) return dbError(error);
  return json({ ok: true });
}

async function handleFcmUnregister(req: Request): Promise<Response> {
  let body: { token?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.token) return json({ error: "token is required" }, 400);
  const { error } = await sb.from("fcm_tokens").delete().eq("token", body.token);
  if (error) return dbError(error);
  return json({ ok: true });
}

// ───────────────────────── Messages ─────────────────────────
// Newest messages first from the database, returned oldest-to-newest. With format=2 the reply also
// says whether older messages exist (load them with before=<oldest sent_at>), when the customer last
// wrote (WhatsApp and Messenger only allow free replies for 24 hours after that) and the chat's state.
async function handleGetMessages(url: URL): Promise<Response> {
  const conversationId = url.searchParams.get("conversation_id");
  if (!conversationId) return json({ error: "conversation_id is required" }, 400);
  const v2 = url.searchParams.get("format") === "2";
  const limit = v2 ? Math.min(Math.max(parseInt(url.searchParams.get("limit") || "80") || 80, 1), 200) : 300;
  const before = url.searchParams.get("before") || "";
  if (before && isNaN(Date.parse(before))) return json({ error: "before must be a date" }, 400);

  let query = sb.from("wa_messages").select("*").eq("conversation_id", conversationId);
  if (before) query = query.lt("sent_at", before);
  const { data, error } = await query.order("sent_at", { ascending: false }).limit(limit + 1);
  if (error) return dbError(error);
  const rows = (data || []) as Record<string, unknown>[];
  const hasMore = rows.length > limit;
  const messages = rows.slice(0, limit).reverse();
  if (!v2) return json(messages);

  const [{ data: lastIn }, { data: conv }] = await Promise.all([
    sb.from("wa_messages").select("sent_at").eq("conversation_id", conversationId).eq("direction", "inbound")
      .order("sent_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("wa_conversations").select("id, status, bot_paused, is_blocked, channel, phone_number, contact_name, assigned_to, last_verified_customer_id").eq("id", conversationId).maybeSingle(),
  ]);
  if (!conv) return json({ error: "Conversation not found" }, 404);
  return json({ messages, has_more: hasMore, last_inbound_at: lastIn?.sent_at || null, conversation: conv });
}

async function handleSystemMessage(req: Request): Promise<Response> {
  let body: { conversation_id?: string; text?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.conversation_id || !body.text) return json({ error: "conversation_id and text are required" }, 400);
  const { error } = await sb.from("wa_messages").insert({
    conversation_id: body.conversation_id, direction: "outbound", content: body.text,
    message_type: "system", sender_type: "system", status: "sent", sent_at: new Date().toISOString(),
  });
  if (error) return dbError(error);
  return json({ ok: true });
}

async function handleDeleteMessage(req: Request): Promise<Response> {
  let body: { message_id?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.message_id) return json({ error: "message_id is required" }, 400);
  const { error } = await sb.from("wa_messages").update({ is_deleted: true }).eq("id", body.message_id);
  if (error) return dbError(error);
  return json({ ok: true });
}

async function handleMarkRead(req: Request): Promise<Response> {
  let body: { conversation_id?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  if (!body.conversation_id) return json({ error: "conversation_id is required" }, 400);

  // Read receipts are a WhatsApp feature — skip Facebook chats (their message ids are not WhatsApp ids)
  const { data: convRow } = await sb.from("wa_conversations").select("channel").eq("id", body.conversation_id).maybeSingle();
  if (convRow?.channel === "facebook") {
    await sb.from("wa_messages").update({ status: "read" })
      .eq("conversation_id", body.conversation_id).eq("direction", "inbound").eq("status", "received");
    return json({ ok: true });
  }

  // Marking the newest message as read marks every earlier one read on WhatsApp too,
  // so one receipt is enough. The rows are then stored as read, so they are never sent again.
  const { data: newest } = await sb
    .from("wa_messages")
    .select("wa_message_id")
    .eq("conversation_id", body.conversation_id)
    .eq("direction", "inbound")
    .eq("status", "received")
    .not("wa_message_id", "is", null)
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (newest?.wa_message_id) {
    try {
      await fetch(`${GRAPH}/${WA_PHONE_NUMBER_ID}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${WA_ACCESS_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: newest.wa_message_id }),
      });
    } catch { /* best-effort */ }
  }
  await sb.from("wa_messages").update({ status: "read" })
    .eq("conversation_id", body.conversation_id).eq("direction", "inbound").eq("status", "received");
  return json({ ok: true });
}

// ───────────────────────── Send text reply to a FACEBOOK chat (agent) ─────────────────────────
// Uses the Messenger Send API with the same Page Access Token as messenger-webhook.
// Replies are only accepted by Meta within 24 hours of the customer's last message.
async function sendFacebookText(conversation_id: string, psid: string, text: string): Promise<Response> {
  const token = Deno.env.get("FB_PAGE_ACCESS_TOKEN") || "";
  if (!token) return json({ error: "Facebook token is not set" }, 500);
  const fbRes = await fetch(`${GRAPH}/me/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: psid }, messaging_type: "RESPONSE", message: { text } }),
  });
  const data = await fbRes.json().catch(() => ({}));
  if (!fbRes.ok) {
    const outside = data?.error?.code === 10 || data?.error?.error_subcode === 2018278;
    return json({ error: outside ? "More than 24 hours have passed since the customer's last message, so Facebook will not deliver a reply. Ask them to message us first." : (data?.error?.message || "Facebook did not accept the message. Please try again.") }, 502);
  }
  await sb.from("wa_messages").insert({
    conversation_id, direction: "outbound", content: text, message_type: "text",
    wa_message_id: data?.message_id || null, status: "sent", sender_type: "agent", sent_at: new Date().toISOString(),
  });
  await sb.from("wa_conversations").update({ last_message: text, last_message_at: new Date().toISOString() }).eq("id", conversation_id);
  return json({ ok: true });
}

// ───────────────────────── Send text reply (agent) ─────────────────────────
async function handleSendText(req: Request, agent: { email: string }): Promise<Response> {
  let body: { conversation_id?: string; text?: string; reply_to?: { id: string; wa_message_id?: string; content?: string; sender_label?: string } };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const { conversation_id, text, reply_to } = body;
  if (!conversation_id || !text?.trim()) return json({ error: "conversation_id and text are required" }, 400);
  if (text.length > 4096) return json({ error: "WhatsApp messages can be at most 4,096 characters. Please split it." }, 400);

  const { data: conv } = await sb.from("wa_conversations").select("phone_number, channel, status").eq("id", conversation_id).maybeSingle();
  if (!conv) return json({ error: "Conversation not found" }, 404);
  if (!conv.phone_number) return json({ error: NO_ADDRESS }, 409);
  const refused = blockedReply(conv);
  if (refused) return refused;

  // Facebook chats go through the Messenger Send API instead of WhatsApp
  if (conv.channel === "facebook") return await sendFacebookText(conversation_id, conv.phone_number, text);

  const payload: Record<string, unknown> = { messaging_product: "whatsapp", ...waAddress(conv.phone_number), type: "text", text: { body: text } };
  if (reply_to?.wa_message_id) payload.context = { message_id: reply_to.wa_message_id };

  const waRes = await fetch(`${GRAPH}/${WA_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!waRes.ok) {
    const err = await waRes.json().catch(() => ({}));
    return json({ error: graphError(err, "WhatsApp did not accept the message. Please try again.") }, 502);
  }
  const result = await waRes.json();
  const waMsgId = result?.messages?.[0]?.id || null;

  const row: Record<string, unknown> = {
    conversation_id, direction: "outbound", content: text, message_type: "text",
    wa_message_id: waMsgId, status: "sent", sender_type: "agent", sent_at: new Date().toISOString(),
  };
  if (reply_to) { row.reply_to_id = reply_to.id; row.reply_preview = reply_to.content; row.reply_sender = reply_to.sender_label; }

  const { data: saved } = await sb.from("wa_messages").insert(row).select().single();
  await sb.from("wa_conversations").update({ last_message: text, last_message_at: new Date().toISOString() }).eq("id", conversation_id);

  return json({ ok: true, message: saved || null });
}

// ───────────────────────── Send media reply (agent uploads image/video/audio/document) ─────────────────────────
// WhatsApp accepts only these formats. The inbox converts other photos to JPG and voice notes to Ogg Opus
// before upload, so anything else reaching here is refused with a plain reason.
const MEDIA_TYPES: Record<string, string[]> = {
  image: ["image/jpeg", "image/png"],
  video: ["video/mp4", "video/3gpp"],
  audio: ["audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/amr"],
};
const MEDIA_BUCKET = "wa-media";

async function handleSendMedia(req: Request): Promise<Response> {
  let formData: FormData;
  try { formData = await req.formData(); } catch { return json({ error: "The file did not arrive. Please try again." }, 400); }
  const file = formData.get("file") as File | null;
  const conversationId = formData.get("conversation_id") as string | null;
  const kind = (formData.get("kind") as string | null) || "document";
  const caption = ((formData.get("caption") as string | null) || "").trim().slice(0, 1024);
  const replyWaId = (formData.get("reply_wa_id") as string | null) || "";
  const replyId = (formData.get("reply_id") as string | null) || "";
  const replyPreview = ((formData.get("reply_preview") as string | null) || "").slice(0, 200);
  const replySender = ((formData.get("reply_sender") as string | null) || "").slice(0, 80);
  if (!file || !conversationId) return json({ error: "file and conversation_id are required" }, 400);
  if (!MEDIA_LIMITS[kind]) return json({ error: "Unsupported file type" }, 400);
  if (!file.size) return json({ error: "This file is empty." }, 400);
  if (file.size > MEDIA_LIMITS[kind]) return json({ error: `This ${kind} is larger than WhatsApp allows (${Math.round(MEDIA_LIMITS[kind] / 1024 / 1024)} MB).` }, 413);
  const mime = (file.type || "application/octet-stream").split(";")[0].trim().toLowerCase();
  if (MEDIA_TYPES[kind] && !MEDIA_TYPES[kind].includes(mime)) {
    return json({ error: kind === "image" ? "WhatsApp only takes JPG or PNG photos." : kind === "video" ? "WhatsApp only takes MP4 or 3GP videos." : "WhatsApp does not take this audio format." }, 415);
  }
  const fileName = (file.name || `${kind}`).replace(/[\\/\u0000-\u001f<>:"|?*]+/g, " ").trim().slice(0, 120) || kind;

  const { data: conv } = await sb.from("wa_conversations").select("phone_number, channel, status").eq("id", conversationId).maybeSingle();
  if (!conv) return json({ error: "Conversation not found" }, 404);
  if (!conv.phone_number) return json({ error: NO_ADDRESS }, 409);
  if (conv.channel === "facebook") return json({ error: "Files can't be sent to Facebook chats yet" }, 400);
  const refused = blockedReply(conv);
  if (refused) return refused;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const uploadForm = new FormData();
  uploadForm.append("file", new Blob([bytes], { type: mime }), fileName);
  uploadForm.append("messaging_product", "whatsapp");
  uploadForm.append("type", mime);
  const uploadRes = await fetch(`${GRAPH}/${WA_PHONE_NUMBER_ID}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_ACCESS_TOKEN}` },
    body: uploadForm,
  });
  if (!uploadRes.ok) {
    const err = await uploadRes.json().catch(() => ({}));
    console.error("media upload failed:", JSON.stringify(err).slice(0, 300));
    return json({ error: graphError(err, "WhatsApp did not accept this file. Please check its format.") }, 502);
  }
  const { id: mediaId } = await uploadRes.json();

  const media: Record<string, unknown> = { id: mediaId };
  if (kind === "document") media.filename = fileName;
  if (caption && kind !== "audio") media.caption = caption;
  if (kind === "audio" && mime === "audio/ogg") media.voice = true;
  const msgBody: Record<string, unknown> = { messaging_product: "whatsapp", ...waAddress(conv.phone_number), type: kind, [kind]: media };
  if (replyWaId) msgBody.context = { message_id: replyWaId };

  const waRes = await fetch(`${GRAPH}/${WA_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(msgBody),
  });
  if (!waRes.ok) {
    const err = await waRes.json().catch(() => ({}));
    return json({ error: graphError(err, "WhatsApp did not accept the file. Please try again.") }, 502);
  }
  const result = await waRes.json();

  // Keep our own copy so the inbox can show what was sent, the same way it shows what customers send.
  let mediaUrl: string | null = null;
  const ext = (fileName.includes(".") ? fileName.split(".").pop()! : mime.split("/")[1] || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
  const path = `sent/${crypto.randomUUID()}.${ext}`;
  const { error: storeErr } = await sb.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (storeErr) console.error("storing sent media failed:", storeErr.message);
  else mediaUrl = sb.storage.from(MEDIA_BUCKET).getPublicUrl(path).data?.publicUrl || null;

  // Documents keep their file name on the first line and any caption after it.
  const content = kind === "document" ? (caption ? `${fileName}\n${caption}` : fileName) : caption;
  const row: Record<string, unknown> = {
    conversation_id: conversationId, direction: "outbound", content, message_type: kind, media_url: mediaUrl,
    wa_message_id: result?.messages?.[0]?.id || null, status: "sent", sender_type: "agent", sent_at: new Date().toISOString(),
  };
  if (replyId) { row.reply_to_id = replyId; row.reply_preview = replyPreview; row.reply_sender = replySender; }
  const { data: saved } = await sb.from("wa_messages").insert(row).select().single();
  const label = { image: "Photo", video: "Video", audio: "Voice note", document: "Document" }[kind] || kind;
  await sb.from("wa_conversations").update({ last_message: `[${kind}] ${caption || (kind === "document" ? fileName : label)}`, last_message_at: new Date().toISOString() }).eq("id", conversationId);

  return json({ ok: true, message: saved || null });
}

// ───────────────────────── Forward a message to another conversation ─────────────────────────
async function handleForward(req: Request): Promise<Response> {
  let body: { message_id?: string; target_conversation_id?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const { message_id, target_conversation_id } = body;
  if (!message_id || !target_conversation_id) return json({ error: "message_id and target_conversation_id are required" }, 400);

  const { data: msg } = await sb.from("wa_messages").select("*").eq("id", message_id).maybeSingle();
  const { data: target } = await sb.from("wa_conversations").select("phone_number, channel, status").eq("id", target_conversation_id).maybeSingle();
  if (!msg || !target) return json({ error: "Message or target conversation not found" }, 404);
  if (!target.phone_number) return json({ error: NO_ADDRESS }, 409);
  if (target.channel === "facebook") return json({ error: "Forwarding to Facebook chats is not supported yet" }, 400);
  if (msg.is_deleted || ["system", "reaction"].includes(msg.message_type)) return json({ error: "This message cannot be forwarded." }, 400);
  const refused = blockedReply(target);
  if (refused) return refused;

  let waRes: Response;
  if (msg.message_type === "text" || !msg.media_url) {
    waRes = await fetch(`${GRAPH}/${WA_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${WA_ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...waAddress(target.phone_number), type: "text", text: { body: msg.content || "" } }),
    });
  } else {
    const waBody: Record<string, unknown> = { messaging_product: "whatsapp", ...waAddress(target.phone_number), type: msg.message_type };
    const docName = msg.message_type === "document" ? String(msg.content || "document").split("\n")[0] : "";
    waBody[msg.message_type] = msg.message_type === "document" ? { link: msg.media_url, filename: docName } : { link: msg.media_url };
    waRes = await fetch(`${GRAPH}/${WA_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${WA_ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(waBody),
    });
  }
  if (!waRes.ok) {
    const err = await waRes.json().catch(() => ({}));
    return json({ error: graphError(err, "WhatsApp did not accept the forwarded message.") }, 502);
  }
  const result = await waRes.json();

  await sb.from("wa_messages").insert({
    conversation_id: target_conversation_id, direction: "outbound", content: msg.content || "", message_type: msg.message_type,
    media_url: msg.media_url || null, wa_message_id: result?.messages?.[0]?.id || null, status: "sent",
    sender_type: "agent", is_forwarded: true, sent_at: new Date().toISOString(),
  });
  await sb.from("wa_conversations").update({ last_message: msg.message_type === "text" ? msg.content : `[${msg.message_type}] ${String(msg.content || "").split("\n")[0]}`, last_message_at: new Date().toISOString() }).eq("id", target_conversation_id);

  return json({ ok: true });
}

// ───────────────────────── Audit log ─────────────────────────
// Records who did what. Never stores passwords, codes or message text.
async function audit(
  who: { id: string; email: string } | null,
  action: string,
  target: string,
  detail: Record<string, unknown> = {},
  ip = "",
): Promise<void> {
  const { error } = await sb.from("staff_audit").insert({
    staff_id: who?.id || null,
    staff_email: who?.email || null,
    action,
    target: String(target || "").slice(0, 200),
    detail,
    ip: ip || null,
  });
  if (error) console.error("audit insert failed:", error.message);
}

// ───────────────────────── Two-step sign-in (TOTP, RFC 6238) ─────────────────────────
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function totpAt(secret: string, step: number): Promise<string> {
  const counter = new Uint8Array(8);
  let n = step;
  for (let i = 7; i >= 0; i--) {
    counter[i] = n & 255;
    n = Math.floor(n / 256);
  }
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const offset = mac[mac.length - 1] & 15;
  const num = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(num % 1_000_000).padStart(6, "0");
}

// Returns the time step that matched, or null. Allows one step either side for clock drift,
// and refuses a step already used, so a code cannot be replayed.
async function checkTotp(secret: string, code: string, lastStep: number): Promise<number | null> {
  if (!secret || !/^\d{6}$/.test(code)) return null;
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now - 1, now, now + 1]) {
    if (step <= lastStep) continue;
    if ((await totpAt(secret, step)) === code) return step;
  }
  return null;
}

function randomString(length: number, alphabet: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function tempPassword(): string {
  const raw = randomString(16, CODE_ALPHABET + "abcdefghjkmnpqrstuvwxyz");
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12)}`;
}

function passwordProblem(password: string, email: string): string | null {
  if (password.length < 12) return "Use at least 12 characters.";
  if (password.length > 200) return "Use 200 characters or fewer.";
  if (password.toLowerCase().includes(email.split("@")[0].toLowerCase())) return "Do not use your email name in the password.";
  if (/^(.)\1+$/.test(password)) return "Do not repeat one character.";
  return null;
}

async function readBody<T>(req: Request): Promise<T | null> {
  try { return await req.json() as T; } catch { return null; }
}

// ───────────────────────── My account ─────────────────────────
function handleMe(agent: Agent): Response {
  return json({
    id: agent.id,
    email: agent.email,
    full_name: agent.full_name,
    role: agent.role,
    permissions: agent.role === "admin" ? Object.fromEntries(SECTIONS.map((s) => [s, "edit"])) : agent.permissions,
    must_change_password: agent.must_change_password,
    totp_enabled: agent.totp_enabled,
    sections: SECTIONS,
  });
}

async function handleChangePassword(req: Request, agent: Agent): Promise<Response> {
  const body = await readBody<{ current?: string; next?: string }>(req);
  if (!body) return json({ error: "Invalid request body" }, 400);
  const current = (body.current || "").slice(0, 200);
  const next = (body.next || "").slice(0, 201);
  const { data: user } = await sb.from("staff_users").select("password_hash, session_version").eq("id", agent.id).maybeSingle();
  if (!user?.password_hash || !bcrypt.compareSync(current, user.password_hash)) {
    return json({ error: "Your current password is not right." }, 400);
  }
  const problem = passwordProblem(next, agent.email);
  if (problem) return json({ error: problem }, 400);
  if (bcrypt.compareSync(next, user.password_hash)) return json({ error: "Choose a password you have not used here." }, 400);
  const version = (user.session_version || 1) + 1;
  const { error } = await sb.from("staff_users").update({
    password_hash: bcrypt.hashSync(next, 10),
    must_change_password: false,
    session_version: version,
  }).eq("id", agent.id);
  if (error) return dbError(error);
  await audit(agent, "password_changed", agent.email, {}, clientIp(req));
  // Other devices are signed out. This device gets a fresh token.
  return json({ ok: true, token: await createSessionToken({ uid: agent.id, sv: version }) });
}

async function handleSignOutEverywhere(req: Request, agent: Agent): Promise<Response> {
  const { data: user } = await sb.from("staff_users").select("session_version").eq("id", agent.id).maybeSingle();
  const { error } = await sb.from("staff_users").update({ session_version: (user?.session_version || 1) + 1 }).eq("id", agent.id);
  if (error) return dbError(error);
  await audit(agent, "signed_out_everywhere", agent.email, {}, clientIp(req));
  return json({ ok: true });
}

async function handleTotpSetup(agent: Agent): Promise<Response> {
  if (agent.totp_enabled) return json({ error: "Two-step sign-in is already on." }, 400);
  const secret = base32Encode(crypto.getRandomValues(new Uint8Array(20)));
  const { error } = await sb.from("staff_users").update({ totp_secret: secret, totp_last_step: 0 }).eq("id", agent.id);
  if (error) return dbError(error);
  const label = encodeURIComponent(`SDF Clothing:${agent.email}`);
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent("SDF Clothing")}&algorithm=SHA1&digits=6&period=30`;
  return json({ secret, uri });
}

async function handleTotpEnable(req: Request, agent: Agent): Promise<Response> {
  const body = await readBody<{ code?: string }>(req);
  const code = (body?.code || "").replace(/\s/g, "");
  const { data: user } = await sb.from("staff_users").select("totp_secret, totp_enabled").eq("id", agent.id).maybeSingle();
  if (!user?.totp_secret || user.totp_enabled) return json({ error: "Start the setup again." }, 400);
  const step = await checkTotp(user.totp_secret, code, 0);
  if (step === null) return json({ error: "That code is not right. Check the time on your phone and try the newest code." }, 400);
  const backup = Array.from({ length: 8 }, () => randomString(10, CODE_ALPHABET));
  const { error } = await sb.from("staff_users").update({
    totp_enabled: true,
    totp_last_step: step,
    backup_codes: backup.map((c) => bcrypt.hashSync(c, 10)),
  }).eq("id", agent.id);
  if (error) return dbError(error);
  await audit(agent, "two_step_enabled", agent.email, {}, clientIp(req));
  return json({ ok: true, backup_codes: backup.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`) });
}

// ───────────────────────── Staff management (admin only) ─────────────────────────
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function handleListStaff(): Promise<Response> {
  const { data, error } = await sb
    .from("staff_users")
    .select("id, email, full_name, role, status, permissions, must_change_password, totp_enabled, last_login_at, created_at")
    .order("created_at", { ascending: true });
  if (error) return dbError(error);
  return json((data || []).map((u) => ({ ...u, permissions: cleanPermissions(u.permissions) })));
}

async function handleCreateStaff(req: Request, agent: Agent): Promise<Response> {
  const body = await readBody<{ email?: string; full_name?: string; permissions?: unknown }>(req);
  if (!body) return json({ error: "Invalid request body" }, 400);
  const email = (body.email || "").trim().toLowerCase().slice(0, 254);
  const fullName = (body.full_name || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!EMAIL_RE.test(email)) return json({ error: "Enter a valid email address." }, 400);
  if (fullName.length < 2) return json({ error: "Enter the person's name." }, 400);
  const permissions = cleanPermissions(body.permissions);
  if (!Object.keys(permissions).length) return json({ error: "Give access to at least one section." }, 400);
  const { data: existing } = await sb.from("staff_users").select("id").eq("email", email).maybeSingle();
  if (existing) return json({ error: "Someone already has this email." }, 409);
  const password = tempPassword();
  const { data, error } = await sb.from("staff_users").insert({
    email,
    full_name: fullName,
    role: "staff",
    status: "active",
    permissions,
    password_hash: bcrypt.hashSync(password, 10),
    must_change_password: true,
    created_by: agent.id,
    approved_by: agent.id,
    approved_at: new Date().toISOString(),
    session_version: 1,
  }).select("id").single();
  if (error) return dbError(error);
  await audit(agent, "staff_created", email, { permissions }, clientIp(req));
  return json({ ok: true, id: data.id, temporary_password: password });
}

async function handleUpdateStaff(req: Request, agent: Agent): Promise<Response> {
  const body = await readBody<{ id?: string; full_name?: string; permissions?: unknown; status?: string }>(req);
  if (!body?.id) return json({ error: "Choose a staff member." }, 400);
  if (body.id === agent.id) return json({ error: "You cannot change your own access here." }, 400);
  const { data: target } = await sb.from("staff_users").select("id, email, role, session_version").eq("id", body.id).maybeSingle();
  if (!target) return json({ error: "Staff member not found." }, 404);
  if (target.role === "admin") return json({ error: "Admin accounts are changed by the owner only." }, 403);
  const update: Record<string, unknown> = {};
  const detail: Record<string, unknown> = {};
  if (typeof body.full_name === "string") {
    const name = body.full_name.trim().replace(/\s+/g, " ").slice(0, 80);
    if (name.length < 2) return json({ error: "Enter the person's name." }, 400);
    update.full_name = name;
    detail.full_name = name;
  }
  if (body.permissions !== undefined) {
    update.permissions = cleanPermissions(body.permissions);
    detail.permissions = update.permissions;
  }
  if (body.status !== undefined) {
    if (body.status !== "active" && body.status !== "disabled") return json({ error: "Invalid status." }, 400);
    update.status = body.status;
    detail.status = body.status;
    if (body.status === "disabled") update.session_version = (target.session_version || 1) + 1;
  }
  if (!Object.keys(update).length) return json({ error: "Nothing to change." }, 400);
  const { error } = await sb.from("staff_users").update(update).eq("id", target.id);
  if (error) return dbError(error);
  await audit(agent, "staff_updated", target.email, detail, clientIp(req));
  return json({ ok: true });
}

async function handleResetStaffPassword(req: Request, agent: Agent): Promise<Response> {
  const body = await readBody<{ id?: string }>(req);
  if (!body?.id || body.id === agent.id) return json({ error: "Choose another staff member." }, 400);
  const { data: target } = await sb.from("staff_users").select("id, email, role, session_version").eq("id", body.id).maybeSingle();
  if (!target) return json({ error: "Staff member not found." }, 404);
  if (target.role === "admin") return json({ error: "Admin accounts are changed by the owner only." }, 403);
  const password = tempPassword();
  const { error } = await sb.from("staff_users").update({
    password_hash: bcrypt.hashSync(password, 10),
    must_change_password: true,
    session_version: (target.session_version || 1) + 1,
    totp_enabled: false,
    totp_secret: null,
    backup_codes: [],
  }).eq("id", target.id);
  if (error) return dbError(error);
  await audit(agent, "staff_password_reset", target.email, {}, clientIp(req));
  return json({ ok: true, temporary_password: password });
}

async function handleSignOutStaff(req: Request, agent: Agent): Promise<Response> {
  const body = await readBody<{ id?: string }>(req);
  if (!body?.id) return json({ error: "Choose a staff member." }, 400);
  const { data: target } = await sb.from("staff_users").select("id, email, session_version").eq("id", body.id).maybeSingle();
  if (!target) return json({ error: "Staff member not found." }, 404);
  const { error } = await sb.from("staff_users").update({ session_version: (target.session_version || 1) + 1 }).eq("id", target.id);
  if (error) return dbError(error);
  await audit(agent, "staff_signed_out", target.email, {}, clientIp(req));
  return json({ ok: true });
}

// The records API (admin-api Worker on Cloudflare) reports what a person did there. It can only write
// "records." actions, and always under the identity of the token it was given.
async function handleAuditEvent(req: Request, agent: Agent): Promise<Response> {
  const body = await readBody<{ action?: string; target?: string; detail?: Record<string, unknown> }>(req);
  const action = String(body?.action || "");
  if (!/^records\.[a-z_]{3,30}$/.test(action)) return json({ error: "Invalid action" }, 400);
  const detail: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body?.detail || {}).slice(0, 5)) {
    if (/^[a-z_]{1,20}$/.test(k) && ["string", "number", "boolean"].includes(typeof v)) detail[k] = typeof v === "string" ? v.slice(0, 60) : v;
  }
  await audit(agent, action, String(body?.target || "").slice(0, 200), detail, clientIp(req));
  return json({ ok: true });
}

async function handleAudit(url: URL): Promise<Response> {
  const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "100") || 100, 1), 200);
  const before = url.searchParams.get("before");
  let query = sb.from("staff_audit").select("id, created_at, staff_email, action, target, detail, ip").order("id", { ascending: false }).limit(limit);
  if (before && /^\d+$/.test(before)) query = query.lt("id", Number(before));
  const { data, error } = await query;
  if (error) return dbError(error);
  return json(data || []);
}

// ───────────────────────── Router ─────────────────────────
type Route = { section?: Section; level?: Level; admin?: boolean; run: (req: Request, url: URL, agent: Agent) => Promise<Response> | Response };

// Each route names the section and level it needs. Routes with no section are open to any signed-in staff member.
const ROUTES: Record<string, Route> = {
  "GET /me": { run: (_r, _u, a) => handleMe(a) },
  "POST /change-password": { run: (r, _u, a) => handleChangePassword(r, a) },
  "POST /sign-out-everywhere": { run: (r, _u, a) => handleSignOutEverywhere(r, a) },
  "POST /two-step/setup": { run: (_r, _u, a) => handleTotpSetup(a) },
  "POST /two-step/enable": { run: (r, _u, a) => handleTotpEnable(r, a) },

  "POST /audit-event": { run: (r, _u, a) => handleAuditEvent(r, a) },

  "GET /staff": { admin: true, run: () => handleListStaff() },
  "POST /staff": { admin: true, run: (r, _u, a) => handleCreateStaff(r, a) },
  "PATCH /staff": { admin: true, run: (r, _u, a) => handleUpdateStaff(r, a) },
  "POST /staff/reset-password": { admin: true, run: (r, _u, a) => handleResetStaffPassword(r, a) },
  "POST /staff/sign-out": { admin: true, run: (r, _u, a) => handleSignOutStaff(r, a) },
  "GET /audit": { admin: true, run: (_r, u) => handleAudit(u) },

  "POST /push-subscribe": { run: (r, _u, a) => handlePushSubscribe(r, a) },
  "POST /push-unsubscribe": { run: (r) => handlePushUnsubscribe(r) },
  "POST /fcm-register": { run: (r, _u, a) => handleFcmRegister(r, a) },
  "POST /fcm-unregister": { run: (r) => handleFcmUnregister(r) },

  "GET /conversations": { section: "whatsapp", level: "view", run: (_r, u) => handleGetConversations(u) },
  "GET /stats": { section: "whatsapp", level: "view", run: () => handleStats() },
  "GET /messages": { section: "whatsapp", level: "view", run: (_r, u) => handleGetMessages(u) },
  "POST /mark-read": { section: "whatsapp", level: "view", run: (r) => handleMarkRead(r) },
  "PATCH /conversation-status": { section: "whatsapp", level: "edit", run: (r) => handleConversationStatus(r) },
  "POST /conversation-block": { section: "whatsapp", level: "edit", run: (r) => handleBlock(r) },
  "GET /team": { section: "whatsapp", level: "view", run: () => handleTeam() },
  "POST /conversation-assign": { section: "whatsapp", level: "edit", run: (r, _u, a) => handleAssign(r, a) },
  "GET /notes": { section: "whatsapp", level: "view", run: (_r, u) => handleGetNotes(u) },
  "POST /notes": { section: "whatsapp", level: "edit", run: (r, _u, a) => handleAddNote(r, a) },
  "POST /note-delete": { section: "whatsapp", level: "edit", run: (r, _u, a) => handleDeleteNote(r, a) },
  "PATCH /conversation-bot-pause": { section: "whatsapp", level: "edit", run: (r) => handleBotPauseToggle(r) },
  "POST /system-message": { section: "whatsapp", level: "edit", run: (r) => handleSystemMessage(r) },
  "PATCH /message-delete": { section: "whatsapp", level: "edit", run: (r) => handleDeleteMessage(r) },
  "POST /send-text": { section: "whatsapp", level: "edit", run: (r, _u, a) => handleSendText(r, a) },
  "POST /send-media": { section: "whatsapp", level: "edit", run: (r) => handleSendMedia(r) },
  "POST /forward": { section: "whatsapp", level: "edit", run: (r) => handleForward(r) },
  "POST /conversation-delete": { admin: true, run: (r) => handleDeleteConversation(r) },

  "GET /inquiries": { section: "enquiries", level: "view", run: () => handleGetInquiries() },
  "PATCH /inquiries-status": { section: "enquiries", level: "edit", run: (r) => handleUpdateInquiryStatus(r) },
};

// Changes worth a line in the audit log. Message text is never stored.
const AUDITED = new Set([
  "PATCH /conversation-status", "POST /conversation-block", "POST /conversation-assign", "POST /notes", "POST /note-delete", "PATCH /conversation-bot-pause", "PATCH /message-delete", "POST /send-text",
  "POST /send-media", "POST /forward", "POST /conversation-delete", "PATCH /inquiries-status",
]);
const OPEN_WHILE_PASSWORD_CHANGE = new Set(["GET /me", "POST /change-password"]);

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });

  const url = new URL(req.url);
  // Works regardless of whether Supabase serves this at /dashboard-api/... or /functions/v1/dashboard-api/...
  const path = url.pathname.replace(/^.*\/dashboard-api/, "") || "/";
  const key = `${req.method} ${path}`;

  try {
    if (key === "POST /login") return await handleLogin(req);

    const route = ROUTES[key];
    if (!route) return json({ error: "Not found" }, 404);

    const agent = await requireAuth(req);
    if (!agent) return json({ error: "Unauthorized — please log in again." }, 401);

    if (agent.must_change_password && !OPEN_WHILE_PASSWORD_CHANGE.has(key)) {
      return json({ error: "Please set a new password first.", must_change_password: true }, 403);
    }
    if (route.admin) {
      if (agent.role !== "admin") return json({ error: "Only an admin can do this." }, 403);
      if (!agent.totp_enabled) return json({ error: "Turn on two-step sign-in first.", need_two_step: true }, 403);
    }
    if (route.section && !can(agent, route.section, route.level || "view")) {
      return json({ error: "You do not have access to this section." }, 403);
    }

    let auditBody: Record<string, unknown> = {};
    if (AUDITED.has(key)) {
      try {
        const peek = await req.clone().json();
        for (const field of ["conversation_id", "id", "status", "bot_paused", "blocked", "message_id", "staff_id"]) {
          if (peek && peek[field] !== undefined) auditBody[field] = peek[field];
        }
      } catch { auditBody = {}; }
    }
    const response = await route.run(req, url, agent);
    if (AUDITED.has(key) && response.status < 400) await audit(agent, key, String(auditBody.conversation_id || auditBody.id || ""), auditBody, clientIp(req));
    return response;
  } catch (e) {
    console.error("dashboard-api error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
