# Intricate Chrome Extension — Product Requirements & Design Requirements (Working Draft)

> **Status:** Draft v0.1  
> **Owner:** <your name>  
> **Date:** <YYYY‑MM‑DD>  
> **Repo/Doc Links:** <TBD>

---

## 1) Executive Summary
- **Problem**: Triggering and managing automation from the browser is clunky; users want a **run‑only** control center that can call **n8n workflows** without exposing workflow internals.  
- **Outcome**: A fast **side‑panel** extension with **multiple subtabs** to browse servers/workflows and **execute webhooks with one click**; track basic run status.  
- **In‑Scope Surfaces**: ☑ Side panel (primary; multiple subtabs) ☐ Popup ☐ Content overlays ☐ Options page ☐ New tab override ☐ Context menu  
- **Non‑Goals**: Editing workflows; deep DOM automation; popup UI.

---
---

## 2) Goals & Non‑Goals
**Primary Goals**  
1. Provide a **Chrome MV3 side panel** with **multiple subtabs**.  
2. Connect to **one or more optional n8n servers**; **load workflows** when API is available.  
3. Present workflows as **buttons that call their webhooks** to execute runs.  
4. Enforce a **run‑only UX** (no editing workflows).

**Secondary Goals**  
- Per‑server environments and quick switching.  
- Payload templates and per‑button presets.  
- Run history and basic status reporting.

**Non‑Goals (v1)**  
- Workflow editing/creation.  
- Enterprise policy management.  
- Content overlays/DOM scraping.

**Success Metrics (KPIs)**  
- Open → interactive ≤ **500ms** p95.  
- Webhook trigger overhead ≤ **300ms** p95.  
- Error rate < **1%** of actions.
---

## 3) Users, Personas, & Use Cases
**Personas**  
- **P1 – Primary user:** <role, context, constraints>  
- **P2 – Secondary user:** <role>

**Key Use Cases** (top tasks the extension must make trivial):  
1. <Use case>  
2. <Use case>  
3. <Use case>

---

## 4) User Stories (MoSCoW Prioritization)
**Must‑Have**  
- As a <persona>, I can <action> so that <value>. (AC‑1 …)  
- …

**Should‑Have**  
- …

**Could‑Have**  
- …

**Won’t‑Have (v1)**  
- …

---

## 5) UX Scope & Surface Map
**Tech & Surface**  
- **Side Panel (Primary) built with React** (or Preact) for componentized UI and performant state updates.

**Subtabs**  
- **Servers**: list n8n servers; add/edit; auth test; **global server switcher** pinned in header (quick select).  
- **Workflows** (Main): per‑server list (API or manual webhooks); search/filter; **Run** buttons; **inline server switcher** (dropdown). Includes a **Quick Actions** strip at the top with **up to 6 “quick execute” tiles** (pinned workflows) that fire immediately.  
- **Runs**: recent executions (if API token present); status, duration, response snippet.  
- **Chat Builder (Claude)**: conversational UI that generates n8n workflow JSON with validate‑preview‑upload flow.  
- **Schedules (Auto‑Run)**: table of **scheduled workflows** with **Next Run**, **Last Run (timestamp)**, **Status icon** (✅ success / ❌ fail / ⏳ pending), **Enable/Disable**, **Run now**.  
- **Settings**: theme, telemetry, backups, export/import, and a **Secrets & Environment** section (env vars, secrets vault, storage modes).

**Progress & Async UX**  
- **Async Execution Toggle** (global + per‑workflow): choose **Foreground (inline)** vs **Background (Service Worker)** execution.  
- **Progress Indicators**: each running job shows a compact row with **state** (Queued → Dispatching → Running → Completed/Failed), **elapsed time**, server name, and a **link to execution** (if available).  
- **Stall Detection**: if a run exceeds a configurable threshold (e.g., 2× p95), surface **Stalled** with a hint to check logs; offer **Open in n8n**.  
- **Batch feedback**: Quick Actions and Schedules show tiny **in‑tile** spinners + last status update.

**Layout**  
- Header: app title, **server selector** (env badge), connectivity indicator, global actions.  
- Tab bar: Servers / Workflows / Runs / Chat / **Schedules** / Settings; users can pin custom groups on Workflows.  
- Content: lists/grids with empty‑state & loading states; **status icons**: ✅ success, ❌ failure, ⏳ in‑progress.  
- **Quick Actions strip**: 1‑6 tiles showing pinned workflows (name, optional badge, last status); **click = execute**, **right‑click = manage** (Replace, Remove, Rename).  
- Run dialog (Workflows): optional payload editor; confirm + execute.

**Navigation & State**  
- Routes: `#/server/:id/tab/:tabId`.  
- Persist servers, tokens (scoped), groups, templates, **quick slots**, **schedules**, **async job history**, **secrets metadata**, and **chat drafts/artifacts** in `chrome.storage.local` (versioned schema).  
- Large artifacts (JSON) kept in IndexedDB if needed.

**Accessibility**  
- WCAG 2.2 AA; tablist/tabpanel roles; `Ctrl/Cmd+[`, `Ctrl/Cmd+]` to switch; `Enter` to run focused item; `Ctrl/Cmd+Enter` sends chat; **hotkeys `1..6`** trigger quick tiles; progress rows expose live regions with textual status.
## 6) Functional Requirements (FR)
**FR‑1 n8n Server Registry**  
- Add/edit/delete servers: **Name**, **Base URL**, **Environment**, **Auth** (None, Basic, Bearer/API key), **Headers** (kv), **Timeout**, **Verify TLS**.  
- **Test Connection** validates reachability and auth.

**FR‑2 Workflow Discovery**  
- With API token: list workflows via n8n REST (read‑only).  
- Without API: allow **manual webhook entries** (URL + label + method + default body).  
- Cache lists; manual refresh.

**FR‑3 Webhook Execution**  
- **Run** sends HTTP (GET/POST) to webhook URL with configured headers/body.  
- Show **in‑flight** state; success toast with HTTP status; failure toast with status + snippet.  
- Optional **idempotency** header; manual **retry with backoff**.

**FR‑4 Run History (if API available)**  
- Show latest executions: status (✅/❌), duration, start time; link to execution page.  
- Filter by status/timeframe.

**FR‑5 Subtabs/Groups**  
- Create **Groups** (custom subtabs) of workflow buttons; drag‑reorder; rename; duplicate.

**FR‑6 Settings & Data**  
- Export/import JSON (servers, groups, templates, schedules, **quick slots**).  
- Optional auto‑refresh of workflow list (min 60s).

**FR‑7 Telemetry (opt‑in)**  
- Anonymous counts for run clicks/results; redact tokens/URLs.

**FR‑8 Accessibility & Keyboard**  
- Full keyboard flow; `Enter` to run focused workflow; `Ctrl/Cmd+Enter` sends chat; **`1..6` fires quick tiles**.

**FR‑9 Offline & Retry**  
- Queue execution intent and prompt on reconnect; never auto‑fire without confirmation.

**FR‑10 Chat Workflow Builder (Claude)**  
- Conversational prompt → **n8n workflow JSON**; client‑side **schema validation**; artifact **preview & diff**; **Download/Copy/Upload** to server (with confirmation).  
- Claude auth via **user key in session** or **proxy backend**.

**FR‑11 Scheduled Auto‑Run**  
- Users can **schedule workflows** to run at intervals (e.g., every 5m/15m/1h/1d) or **CRON‑like** expressions (v2).  
- Each schedule stores: `{ serverId, workflowId or webhookUrl, method, bodyTemplate?, headers?, interval, enabled }`.  
- Use **`chrome.alarms`** to trigger runs while Chrome is open; display **Next Run**, **Last Run**, and **Status** (✅ success / ❌ fail / ⏳ pending).  
- **Run now** action to execute immediately.  
- Prevent overlapping runs per schedule (queue or skip with notice).  
- Gracefully handle offline: missed triggers surface as **skipped** with timestamp.

**FR‑12 Server Switching**  
- **Global server selector** in header affects default context.  
- **Workflows tab** includes inline **server dropdown** to switch target server without leaving the tab.  
- Respect per‑button server override if configured.

**FR‑13 Quick Execute (Pinned Tiles)**  
- Provide **1–6 configurable quick‑execute tiles** at top of the Workflows tab.  
- A tile maps to `{ serverId, workflowId|webhookUrl, method, headers?, defaultBody? }`.  
- Users can **pin** workflows from the list into an empty slot, **replace**, **remove**, **reorder** (drag), and **rename** tiles.  
- Clicking a tile **executes immediately** (no dialog) using the tile’s stored server and payload; show toast with result and update tile **last status** (✅/❌) and **last run time**.  
- If the tile references a server that no longer exists, show a **Resolve** prompt (choose another server or delete).  
- Optional **confirm before run** toggle per tile for safety.  
- **Hotkeys `1..6`** trigger the corresponding tile when the Workflows tab is focused.

**FR‑14 Settings → Secrets & Environment**  
- **Environment Variables**: fields for `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and **custom entries** `{ key, value }`.  
- **Secrets**: username/password pairs and arbitrary API tokens. Inputs are **masked** by default with **hold‑to‑reveal**, and **Copy** buttons.  
- **Storage Modes**: (A) **Session‑only** → store in `chrome.storage.session` and purge on browser restart; (B) **Encrypted‑at‑rest** → encrypt values with user‑supplied **passphrase** using Web Crypto (PBKDF2 + AES‑GCM) and store ciphertext in `chrome.storage.local`. Passphrase is **not stored**.  
- **Validation / Test**: for known providers (OpenAI/Anthropic), provide a **Test Key** action that makes a minimal request and surfaces success/failure with error detail (never logs the raw key).  
- **Binding**: allow setting default LLM provider for Chat Builder; per‑server override possible.  
- **Export/Import**: exports **exclude secrets by default**; optional checkbox to include **encrypted secrets**, requiring a passphrase on import.  
- **Auto‑redaction**: secrets never appear in logs/telemetry; UI shows last‑used timestamps, not values.

**FR‑15 Async Execution Mode & Progress**  
- **Mode selector**: Global setting + per‑run override to execute **Foreground** (panel waits for response) or **Background** (delegated to Service Worker).  
- **Background queue**: SW maintains a **FIFO queue** with configurable **concurrency** (default 2) and retry policy (exponential backoff; max attempts).  
- **Job state machine**: `QUEUED → DISPATCHING → RUNNING → COMPLETED|FAILED|STALLED|CANCELLED` with timestamps and latency metrics.  
- **Progress UI**: visible in Workflows and Runs tabs; shows live status, elapsed time, and **Open in n8n** link if execution ID is known.  
- **Cancellation**: allow **cancel tracking** client‑side; if the n8n API supports termination, expose **Stop on server** (optional capability flag).  
- **Resilience**: queue persists across SW restarts; jobs resume polling where applicable.

**FR‑16 n8n Logs & Stall Detection**  
- When API token is present, query **executions/logs endpoints** to fetch latest status and error details.  
- Define **stall threshold** (e.g., 2× p95 or user‑set minutes). When exceeded, mark job **Stalled** and surface a banner with last heartbeat time and link to execution page.  
- On failure, show **HTTP status**, brief error text, and a **Copy details** action.  
- If webhook responses include an **execution identifier** (header/body), capture it to enable precise status polling; otherwise, fall back to **best‑effort** matching (time window, workflow ID).
## 7) Non‑Functional Requirements (NFR)
- **Performance**: Side panel TTI ≤ 500ms p95; workflow list render ≤ 200ms p95 for 500 items; button click overhead ≤ 300ms p95.  
- **Scheduler accuracy**: `chrome.alarms` jitter within **±60s** acceptable; show next expected run time.  
- **Async responsiveness**: Progress UI updates within **≤1s** cadence during RUNNING state.  
- **Reliability**: 99.9% action success excluding server/network errors; graceful errors.  
- **Security**: No secrets in content scripts; tokens stored scoped to server; never logged.  
- **Privacy**: Local‑first; user‑controlled export/delete.  
- **Compatibility**: Chrome MV3 latest + 2.  
- **Internationalization**: i18n messages.json; RTL OK.
## 8) System Architecture (MV3)
**Components**  
- **Service Worker**: network client for webhook/API; request signing; backoff; migrations; **`chrome.alarms` scheduler** for auto‑runs; optional notifications; **Async Job Queue** with concurrency control and persistence; **LLM client** when proxying Claude via SW.  
- **Side Panel UI (React)**: ServerManager, WorkflowList, **QuickActionsBar**, **ProgressList**, RunDialog, RunsTable, **ChatBuilder**, **SchedulesTable**, **SettingsSecrets**; state via Zustand/Redux with persistence.  
- *(No popup or content scripts in v1.)*

**Async Job Queue**  
- Persistent queue stored in `chrome.storage.local` with in‑memory mirrors for speed.  
- Job record: `{ id, createdAt, serverId, request: { url, method, headers, body }, state, attempts, lastUpdateAt, executionId? }`.  
- Concurrency default **2**; backoff base **1s**, jitter ±20%, max attempts **3**.  
- Heartbeat timer updates progress rows and triggers **stall detection**.

**Execution Tracking**  
- If response returns/infers **executionId**, SW starts a polling loop against n8n **executions** endpoint until terminal state or timeout.  
- Without executionId, SW records HTTP result and duration; optional **best‑effort** status fetch by matching recent executions (time window + workflow ID).

**Scheduling Flow**  
1. User creates schedule → stored in `chrome.storage.local` → SW registers/updates `chrome.alarms`.  
2. Alarm fires → SW enqueues job with schedule metadata → queue runs according to concurrency → result stored → UI shows **Last Run** and **Status**.  
3. Overlap protection via job locks; stale locks cleared on restart.

**Networking**  
- Cross‑origin requests from SW or side panel; require **host_permissions** per server domain (progressive).  
- Auth: Basic or Bearer token header; custom headers; timeout + abort controllers.

**Data Model (adds)**  
- `AsyncJob`: { id, serverId, workflowRef, request, state, attempts, createdAt, lastUpdateAt, executionId?, outcome? }
- `QuickSlot`: { id: 1..6, title, serverId, workflowRef: { id? webhookUrl? }, method, headers, defaultBody?, lastRunAt?, lastRunStatus?, lastRunCode? }  
- `Schedule`: { id, serverId, workflowRef: { id? webhookUrl? }, method, headers, bodyTemplate?, intervalSec, enabled, lastRunAt?, lastRunStatus?, lastRunCode?, lastRunLatencyMs?, nextRunAt? }  
- `SecretsMeta`: { storageMode: "session"|"encrypted", lastUsed?: { provider: string, at: number } }

**React Notes**  
- Virtualized lists for large workflow sets; optimistic UI for quick slot edits and schedule toggles; **live region** updates for progress rows with aria‑labels.
## 9) Permissions (Justification Table)
| Permission | Why it’s needed | Scope limits | Risk | Mitigation |
|---|---|---|---|---|
| `sidePanel` | Provide side panel UI | UI surface only | Low | None |
| `storage` | Persist servers, groups, drafts, settings, schedules | local only; secrets encrypted or session | Low | Versioned schema; redaction |
| `alarms` | Schedule auto‑run triggers | event‑driven; no background page | Low | User‑visible schedules; cancel anytime |
| `clipboardWrite` (optional) | Copy masked keys/tokens | user‑gesture only | Low | Mask by default; explicit copy action |
| `https://*/*` (n8n hosts) | Call n8n servers/webhooks | per‑server domain only | Med | **Progressive host permissions**; explicit approval |
| `https://api.openai.com/*` (optional) | Test/Call OpenAI | single domain | Med | Progressive host permission; minimal test call |
| `https://api.anthropic.com/*` or proxy host | Call Claude/proxy | single domain | Med | Prefer proxy; short‑lived tokens; never log keys

_Default install requests `sidePanel`, `storage`, and `alarms`. Other hosts/notifications are requested progressively or behind toggles._

_Default install requests `sidePanel`, `storage`, and `alarms`. Other hosts/notifications are requested progressively or behind toggles._

_Default install requests only `sidePanel` and `storage`. n8n & Claude/proxy domains are requested progressively when configured._

_Default install requests only `sidePanel` and `storage`. n8n domains are requested progressively when you add a server._

_Add others only if absolutely necessary (downloads, clipboardWrite, declarativeNetRequest, etc.)._

---

## 10) Security & Privacy Requirements
- **Secret Storage**: Session mode keeps keys ephemeral; Encrypted mode uses PBKDF2 + AES‑GCM with user passphrase **not stored**.  
- **No plaintext secrets** in logs/telemetry/exports by default; export of secrets requires explicit consent and passphrase.  
- **Origin boundaries**: secrets are never available to content scripts; only SW/side panel access via SecretManager.  
- **Network**: TLS only; timeouts; aborts; no silent retries for destructive ops.  
- **Key Hygiene**: allow **Clear all secrets**; show last‑used timestamps only.  
- **LLM Safety**: redact PII in prompts when possible; cap tokens; enforce rate limits.  
- **User Confirmation**: before uploading workflows to n8n or changing schedules, require explicit confirm; show diffs where applicable.
---

## 11) Error Handling & Observability
- Error envelope: `{ code, message, context, retryable }`.  
- Toasts for success/failure; **copy response** action.  
- Telemetry (opt‑in): `server_added`, `workflow_loaded`, `webhook_execute`, `webhook_fail`, `latency_ms`, `job_state_change`, `stalled_job`.  
- Background health checks via `alarms`; banner when server unreachable.  
- **Stall handling**: if a job exceeds the threshold, mark **Stalled**, continue polling at lower frequency, and provide **Open in n8n** + **Copy diagnostics**.  
- **Logs integration**: when API token exists, fetch execution logs/errors and show a **Log tab** in Runs detail; cap size; redact secrets.
---

## 12) Testing Strategy
**Unit**: stores; auth handling; templates; timeout/abort; JSON schema validation; diff; scheduler calculations; overlap lock; quick slot mutation & execution; **queue state machine**; stall threshold logic.  
**Integration**: background ↔ UI messaging; progressive host permissions; export/import; Claude/proxy flow; alarms firing with mocked timers; quick slot hotkeys (1..6); **execution polling** happy/failure/stalled paths.  
**E2E (Playwright)**: foreground vs background execution; queued jobs processed with concurrency; progress rows update; stalled jobs banner; log snippet fetched (mock); schedules firing; server switcher; offline queue; failure paths.  
**Manual QA**: async toggle, progress list, stall detection thresholds, long‑running jobs, logs panel, i18n, a11y.
---

## 13) Release, Distribution & Compliance
- **Manifest v3** configured; icons (16/24/32/48/128), promo images.  
- **Listing**: clear value prop, screenshots, short & long descriptions.  
- **Privacy Policy**: describes data collection, purpose, retention, controls.  
- **Staged Rollout**: 5% → 25% → 100%; crash/complaint thresholds to halt.  
- **Versioning**: SemVer; migration steps in SW on update.

---

## 14) Roadmap & Milestones (example)
- **M0 – Discovery & PRD sign‑off** (1–2 wks): interviews, target sites, permissions list.  
- **M1 – Prototype** (2 wks): core feature A; happy path; no auth.  
- **M2 – Auth + Storage** (1 wk).  
- **M3 – E2E + Perf** (1 wk).  
- **M4 – Launch Prep** (1 wk): listing, docs, privacy review.

---

## 15) Risks & Mitigations
- Site DOM volatility → selector registry, resilient heuristics, visual anchors.  
- Breaking CSP → avoid remote code, use `scripting` API properly.  
- Background SW idle → alarms, event‑driven architecture, queue persistence.  
- Over‑permissions → host allowlist UI; progressive permission requests.

---

## 16) Open Questions
1. Target websites & exact interactions?  
2. Required third‑party APIs or backend components?  
3. Monetization (free, one‑time, subscription)?  
4. Data retention & export policy?  
5. Enterprise controls (managed policies)?

---

## 17) Acceptance Criteria
| ID | Feature | Given | When | Then |
|---|---|---|---|---|
| AC‑1 | Add server | Settings open | user submits base URL and (optional) token | Connection test passes/ fails with actionable error |
| AC‑2 | Host permission | domain not approved | user saves server | Chrome prompts for host permission; on approve, server saved |
| AC‑3 | Load workflows | server has API token | user opens Workflows | List loads ≤500ms p95 (cached) or shows retry |
| AC‑4 | Manual webhook | server w/o API | user adds webhook URL | A button appears with label; pressing Run hits the URL |
| AC‑5 | Execute webhook | a workflow is listed | user clicks Run | Request sent with headers/body; success toast (status); failure toast (code + snippet) |
| AC‑6 | Payload template | template exists | user opens Run dialog | Template pre‑fills; edits allowed; saved per button |
| AC‑7 | Runs table | API token present | user opens Runs | Recent executions display with status and duration |
| AC‑8 | Keyboard | a workflow focused | user presses Enter | Execution starts; focus remains |
| AC‑9 | Export/Import | settings exist | user exports/imports JSON | File excludes secrets by default; encrypted include works with passphrase |
| AC‑10 | Chat generate | Claude/proxy configured | user describes an automation | A valid n8n JSON is produced **or** validation errors are shown with pointers |
| AC‑11 | Upload workflow | valid JSON & server chosen | user clicks Upload and confirms | Workflow is created/updated on n8n; success toast with link |
| AC‑12 | Schedule create | a workflow exists | user creates a schedule | Schedule appears with **Next Run**; `alarms` registered |
| AC‑13 | Schedule fire | schedule enabled | next trigger occurs | **Last Run** timestamp updates; **Status** icon shows ✅/❌; **Next Run** recalculated |
| AC‑14 | Run now | schedule exists | user clicks Run now | Execution triggers immediately and status updates |
| AC‑15 | Server switch (Workflows) | multiple servers configured | user switches server in dropdown | The list and Run actions now target the selected server |
| AC‑16 | Pin quick tile | workflows listed | user clicks “Pin to Quick Actions” | Tile appears in the strip (1–6), firing the same workflow |
| AC‑17 | Hotkey quick run | quick tiles exist | user presses `1..6` | Corresponding quick tile executes; toast shows outcome; tile status updates |
| AC‑18 | Replace quick tile | a quick tile exists | user selects Replace and picks another workflow | Tile now maps to new workflow (server included) and persists |
| AC‑19 | Broken quick tile | mapped server missing | user clicks the tile | A Resolve prompt appears to choose another server or remove the tile |
| AC‑20 | Async toggle | global default set to Background | user runs a workflow | Job is enqueued and progress appears in **ProgressList**; UI remains responsive |
| AC‑21 | Queue concurrency | queue configured at 2 | user triggers 3 runs | Two run concurrently; the third remains **Queued** until a slot frees |
| AC‑22 | Stall detection | stall threshold set | a run exceeds threshold | Job marked **Stalled**; banner with link to n8n execution appears |
| AC‑23 | Logs panel | API token present | user opens a failed run detail | Error/log snippet is displayed (redacted) |
| AC‑24 | Resume after restart | jobs enqueued | Chrome restarts | Queue resumes; in‑flight jobs show last known state and continue polling if possible
---

## 18) Implementation Notes & Snippets (MV3 placeholders)
**manifest.json (sketch)**
```json
{
  "manifest_version": 3,
  "name": "<Extension Name>",
  "version": "0.1.0",
  "action": { "default_popup": "popup.html" },
  "permissions": ["storage", "scripting", "activeTab", "sidePanel"],
  "host_permissions": ["https://example.com/*"],
  "background": { "service_worker": "sw.js" },
  "side_panel": { "default_path": "sidepanel.html" },
  "options_page": "options.html"
}
```

**Message passing (sketch)**
```js
// content.js
chrome.runtime.sendMessage({ type: "PARSE", url: location.href });

// sw.js
chrome.runtime.onMessage.addListener(async (msg, sender, sendResponse) => {
  if (msg.type === "PARSE") {
    // validate host, fetch/process, respond
    sendResponse({ ok: true });
  }
  return true; // async
});
```

**Storage schema (sketch)**
```ts
// settings
{
  theme: "system",
  allowHosts: ["example.com"],
  flags: { experimental: false }
}
```

---

## 19) Appendix
- Chrome review checklist  
- Privacy/permissions justification  
- A11y checklist  
- i18n checklist  
- Incident playbook (revocation, hotfix, rollback)

