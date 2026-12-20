# SDF Admin Panel and WhatsApp inbox

Served at https://inbox.sdfltd.com by GitHub Pages from this public repo. The Android app (SDF Inbox, Capacitor) opens the same address. Nothing secret may ever be committed here: keys, tokens and passwords live only in Supabase function secrets.

## Parts

- `index.html` sign-in. Asks for a 6-digit authenticator code (or a backup code) when two-step sign-in is on, then sends each person to `dashboard.html` (inbox) or `admin.html` (panel) by their access.
- `dashboard.html` WhatsApp and Messenger inbox.
- `admin.html` + `admin/` the main admin panel: Overview, Staff and access, Activity log, My account. Scripts and styles are separate files so the page's Content-Security-Policy can forbid inline script.
- `vendor/qrcode.js` qrcode-generator 1.4.4 (MIT), draws the two-step QR code locally.
- `supabase/functions/dashboard-api/index.ts` the backend (Supabase project sdf-bot-system). This file must always match the deployed function. Deploy by pasting it into the Supabase function editor, then commit.

## Access rules (dashboard-api)

- Sessions are HMAC-signed tokens carrying the staff id and `session_version`. Disabling a person, resetting their password, changing your own password or "sign out everywhere" bumps the version, so every old token dies at once.
- Sections: whatsapp, enquiries, nda, agreements, complaints, meetings, jobs, suppliers. Each staff member has `view` or `edit` per section in `staff_users.permissions`. Admins have everything. Every route in `ROUTES` names the section and level it needs.
- Admin-only routes (staff, activity log, deleting chats) also need two-step sign-in turned on.
- New staff get a temporary password shown once to the admin and must set their own (12+ characters) before anything else works.
- Sign-in is limited to 5 failures per email and 20 per IP in 15 minutes. Wrong two-step codes count as failures. A code cannot be used twice.
- `staff_audit` records sign-ins, access changes and edits. Never store passwords, codes or message text in it.

## Plan

1. Done (20 December 2026): staff management, section access, two-step sign-in, activity log.
2. Next: enquiries, NDAs, agreements, meetings and jobs tabs from Cloudflare D1.
3. Complaints (with CAPA) and suppliers, calling the existing Cloudflare Workers so emails, PDFs and rules stay in one place.
4. Retire the separate team links on the form Workers.
