# SDF Admin Panel and WhatsApp inbox

Served at https://inbox.sdfltd.com by GitHub Pages from this public repo. The Android app (SDF Inbox, Capacitor) opens the same address. Nothing secret may ever be committed here: keys, tokens and passwords live only in Supabase function secrets.

## Parts

- `index.html` sign-in. Asks for a 6-digit authenticator code (or a backup code) when two-step sign-in is on, then sends each person to `dashboard.html` (inbox) or `admin.html` (panel) by their access.
- `dashboard.html` + `inbox/` WhatsApp and Messenger inbox, rebuilt 20 December 2026. `inbox.js` (all behaviour), `inbox.css`, `guard.js` (sign-in check before paint), `ogg.js` (turns Chrome's WebM voice recordings into Ogg Opus without re-encoding, the only format WhatsApp plays as a voice note). Same CSP rules as the panel, so no inline script or style. Bump `?v=` on these links too.
- `admin.html` + `admin/` the main admin panel: Overview, Staff and access, Activity log, My account. Scripts and styles are separate files so the page's Content-Security-Policy can forbid inline script.
- `admin/records.js` record pages (enquiries, NDAs, agreements, factory visits, visitor documents, suppliers, job applications, complaints). Talks to `https://panel-api.sdfltd.com/v1`, the `admin-api` Worker in the sdfltdit/development repo (`services/workers/admin-api`), which checks the panel session through `/me` and logs changes through `/audit-event`. View access lists and opens records, edit access changes status (enquiries and jobs only), notes and archive, and an admin with two-step sign-in can export CSV and delete for good after typing DELETE.
- `vendor/qrcode.js` qrcode-generator 1.4.4 (MIT), draws the two-step QR code locally.
- `supabase/functions/dashboard-api/index.ts` the backend (Supabase project sdf-bot-system). This file must always match the deployed function. Deploy by pasting it into the Supabase function editor, then commit.

## Look (chosen by the owner, 20 December 2026)

- Dark only. Ground #0b1016, cards #121a23 with a 1px #1f2a37 line, wells #0e151d, text #e9eef4, muted #9aa6b4 (never lighter), one teal accent #2dd4bf with dark ink #04201c on it.
- Tinted icon chips per section (teal, blue, violet, amber, red) and status chips with one meaning per colour: teal done or paid, blue waiting on customer, orange waiting on us, red overdue or problem, violet in production, grey draft or closed.
- Inter for text and Space Grotesk for headings and big numbers, served from `vendor/fonts` (OFL). No outside fonts or scripts.
- The full design (home, record page, Android home, design kit) is the Claude Design canvas "SDF Admin Panel design". New screens follow its kit.
- The page CSP forbids inline styles and scripts: use classes in `admin/admin.css`. Bump the `?v=` on the CSS and JS links in `admin.html` with every change, or browsers keep the old files for up to 10 minutes.

## Inbox rules (dashboard-api)

- Block (`POST /conversation-block`) always blocks here and also calls Meta's Block Users API, which only works for someone who wrote in the last 24 hours. `is_blocked` records whether WhatsApp accepted it. Sending text, files or forwards to a blocked chat is refused by the server, and a blocked chat must be unblocked before its status can change.
- WhatsApp and Messenger only deliver free replies within 24 hours of the customer's last message. `/messages?format=2` returns `last_inbound_at`, and the inbox closes the composer when the window has passed. Graph errors are turned into plain reasons by `graphError`.
- Photos must be JPG or PNG up to 5 MB (the inbox converts others), videos MP4 or 3GP up to 16 MB, voice notes Ogg Opus (sent with `voice: true`). Anything else goes as a document. Every file staff send is also stored in the `wa-media` bucket under `sent/`.
- One chat per WhatsApp address. Until 20 December 2026 the webhook looked chats up with a query that failed when a number had two chats, so every new message started another one, and a blocked number simply got a new, unblocked chat. whatsapp-webhook v178 takes the newest chat, treats a number as blocked if any of its chats is blocked, and blocks the number on WhatsApp as soon as a blocked contact writes again (that message opens Meta's 24-hour window). Blocking from the inbox applies to every chat of the number. On 20 December 2026 the duplicates were merged (568 chats became 518, no message lost; backups in `wa_conversations_backup_20261220` and `wa_messages_conv_backup_20261220`), and a unique index on (channel, phone_number) now stops new duplicates.
- WhatsApp usernames: some customers hide their number, and the webhook then gets only a business-scoped user ID (BSUID, for example `BD.1529…`). It is stored in `phone_number` as the address (and in `wa_user_id`), replies go in `recipient` instead of `to`, and the inbox shows "Number hidden". About 57 older chats from before v178 have no address at all and cannot be replied to.
- A chat's `last_message_at` follows its newest real message through the database trigger `wa_messages_touch_conversation` (system notes do not count), so the list always shows whoever wrote last at the top. 17 old July chats had a placeholder date and were put right on 20 December 2026.
- Chat details (20 December 2026): "Customer records" come from `GET https://panel-api.sdfltd.com/v1/contact` (admin-api), matched by the chat's number, the emails on those records and the verified customer ID, limited to sections the person may view; each card opens `admin.html#<resource>/<id>`. "Handled by" sets `wa_conversations.assigned_to` (`/team`, `/conversation-assign`), shown as a chip in the list, header and a "Mine" tab. "Team notes" live in `wa_notes` (`/notes`, `/note-delete`, removal hides only). Long bot replies fold behind "Show more".
- Unread = inbound rows still `received`; opening a chat calls `/mark-read`. There is no mute: notifications are sent by whatsapp-webhook, which this repo does not hold.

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
