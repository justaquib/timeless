# Email Scheduler — Implementation Plan

## Goal
Add one-time scheduled sending to compose. A scheduled batch is stored in a cloud Express service and delivered at the chosen time even when the app or the user's machine is off. The existing "Send now" flow stays unchanged.

## Confirmed decisions
- **Backend:** Express + TypeScript on Render/Railway, always-on + persistent disk (SQLite) + internal poller every ~15–30s.
- **Delivery:** SMTP with the user's existing settings. The create request carries SMTP settings; the backend encrypts them at rest, uses them for the job, then discards them on a terminal state.
- **Call path:** The Tauri core (Rust) proxies all cloud calls — it attaches the stored SMTP settings (which include the password) and the API key. The renderer never sees the SMTP password or API key. Live status is a cloud WebSocket held by Rust and forwarded to the UI as Tauri events, with HTTP polling fallback. A closed app reconciles status on next open.
- **Scope:** one-time schedules only. Recurring cron, multi-user accounts, and Gmail-API send are out of scope.
- **Auth:** single-tenant shared API key (`SCHEDULER_API_KEY` env), hashed at rest and compared constant-time; stored securely in Rust. Rotate by updating both sides.

## Precise terms
- **Job** = one compose action = a batch. It sends separate personalized messages to each recipient (plus cc/bcc), paced ~3s apart (mirrors the current send).
- **Snapshot:** recipients/subject/body/attachments are captured when scheduling; later draft edits do not affect the scheduled send.
- **Account/tenant** = the single SMTP sender identity (one config). No multi-tenancy in v1.

## Architecture
```
React (renderer) --Tauri IPC--> Rust core --HTTPS/WS--> Express cloud --SMTP--> mailboxes
                                   │                        │
                            SMTP settings + API key     jobs + encrypted SMTP (transient)
                            (secure local store)        SQLite on persistent volume
```
- Rust↔cloud: HTTPS for CRUD, WebSocket for live status (fallback: Rust polls HTTP and pushes Tauri events).
- Renderer↔Rust: Tauri commands/events; renderer holds no secrets.

## Interfaces
**Renderer ↔ Rust (Tauri commands/events):**
- `scheduler_configure(url, apiKey)` — store (URL non-secret, API key in secure store), test health.
- `scheduler_schedule(payload)` — read stored SMTP settings incl. password, read attachment bytes, POST, return `{id, status, scheduledAt}`.
- `scheduler_cancel(id)` — DELETE.
- `scheduler_statuses()` / `scheduler_status(id)` — GET list/status.
- event `scheduler-status` — pushed updates from the cloud WebSocket/poll.

**Rust ↔ cloud (HTTPS/WS):**
- `POST /api/v1/schedules` — headers `X-API-Key`, `Idempotency-Key`; body: `recipients[{email,name}]`, `cc[]`, `bcc[]`, `subject`, `body`, `attachments[{name,contentType,size,data(base64)}]`, `scheduledAt` (UTC ISO), `from{name,email}`, `smtp{host,port,security,username,password}`, `dailyLimit` → `201 {id,status:"scheduled",scheduledAt}`.
- `GET /api/v1/schedules/:id`, `GET /api/v1/schedules`, `DELETE /api/v1/schedules/:id` (`409` if already sending), `GET /api/v1/health`.
- `WS /ws` (auth via first message/subprotocol) → status push `{id,status,...}`.

## Data model (job)
`id`, recipients, cc/bcc, subject/body, attachment payload (base64), `scheduled_at` (UTC), `status` (`scheduled|sending|sent|failed|cancelled`), `attempts`, `last_error`, `sent_at`, `created_at`, encrypted `smtp` ciphertext, unique `idempotency_key`, and per-recipient `deliveries` (`email, status, messageId, error`) so retries skip already-sent recipients.

## Implementation tasks (ordered)
1. **Backend scaffold:** Express+TS, env (`API_KEY`, `ENCRYPTION_KEY`, port), health, API-key middleware (constant-time), validation, rate limit, body-size cap.
2. **Storage:** SQLite on persistent volume; schema (jobs, deliveries, idempotency unique); ensure/migrate.
3. **Encryption:** AES-256-GCM for SMTP at rest (key from env); encrypt on create, decrypt at send, delete on terminal/cancel.
4. **Send:** nodemailer SMTP (plain+HTML+attachments); per-recipient loop with ~3s gap; per-message rolling 24h quota check; retry up to 3 with backoff; store per-recipient results; continue batch on partial failure.
5. **Worker:** claim due jobs (`scheduled`→`sending` with lease) to avoid double-send; process to terminal; if the cloud is down, jobs stay due and retry when back (attempt limit).
6. **WebSocket:** `/ws` auth + broadcast status changes; HTTP status endpoints as fallback.
7. **Rust commands:** attachment base64 reader (reuse `attachment_directory`, validate id/size); `configure` (secure store for key); `schedule` (read stored SMTP incl. password, read attachments, POST); `cancel`; `statuses`; register in `lib.rs` `generate_handler`.
8. **Rust status subscriber:** background WS to cloud with reconnect/backoff + HTTP poll fallback; emit `scheduler-status` Tauri events.
9. **Frontend service/hook:** `schedulerApi` (IPC wrapper) + `useScheduledMail` (smart: schedule/cancel/status/subscribe, local cache); additive persisted store for pending schedules.
10. **UI:** `ScheduleEmailDialog` (dumb; native `datetime-local` + `Intl`, no new frontend dep), `ComposeDeliveryPanel` (dumb; Schedule action + scheduled state), wire `ComposeView`; feature-gated, leave Send now untouched.
11. **Config/security:** URL non-secret; API key via secure secret command; connection test; rotation instructions.

## Security
- HTTPS/WSS only; key hashed at rest + constant-time compare; never log bodies or credentials.
- Encrypt SMTP at rest (AES-256-GCM, key from env/secret store); delete on terminal state or cancellation.
- Validate recipient counts/sizes/content types; cap total request body; rate-limit create/cancel.
- Personal single-tenant; document key rotation.

## Failure modes / behavior
- App closed at fire time: cloud still sends (the goal).
- Cloud down at fire time: job stays due; retries when back (attempt limit); surfaces failed.
- SMTP failure: retry 3 with backoff, then per-recipient failed; continue batch; UI shows summary.
- Partial send: per-recipient state prevents resending on retry.
- Duplicate create (same idempotency key): return existing job.
- Cancel after sent: no-op/409; before scheduled: cancel + drop creds.
- **Cancel with app closed:** not possible via the app (no web UI in scope) — documented limitation.
- Timezone/DST: capture the absolute instant at schedule time in the device timezone; store UTC; render local via `Intl`.
- Attachments: base64 inline with a request-body cap; if exceeded, return a clear error (future: upload-by-URL endpoint). Compose sends plain text unless `htmlBody` is added.

## Rollout / migration
- Additive: no changes to existing send/draft/template data. New backend tables; new local keys additive.
- Feature-gated: scheduling only when backend URL+key are configured; otherwise Send now is unchanged.
- Deploy backend first, then ship the app update; document setup (deploy, set env, paste URL+key in secure settings, test connection).

## Validation
- Unit: UTC conversion, validation, idempotency, retry/backoff, quota, auth (401/403), cancel semantics, per-recipient skip on retry.
- Integration (test SMTP/Mailtrap): schedule ~2 min ahead → arrives; app closed at fire → still sent; cancel before fire → not sent; backend restart → job retained and still sent; duplicate submit → one job; WS delivers status while open; polling fallback when WS blocked; partial failure does not resend already-sent recipients.
- Manual: schedule from compose, observe status, cancel, confirm no duplicate send.

## Out of scope
Recurring schedules, multi-user/accounts, Gmail API send, rich-text/HTML authoring, attachment upload-by-URL, web UI for cancel-when-closed.

## Constraints
- Files ≤403 lines; smart/dumb separation; no secrets in renderer persistence/logs/source.
- Backend deps (express, ws, nodemailer, better-sqlite3); Rust WS client dep if used; frontend uses native APIs only (no new frontend dep). Dependency approval applies.
- Run `npm run build`, `npm run check:file-length`, and backend build/tests.
