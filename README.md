# limitless-labs.ai-test

A minimal document app demonstrating server-owned, WebSocket-observed
long-running operations (LROs). LRO 1 (Approve and Publish) is implemented
end to end; see [DESIGN.md](./DESIGN.md) for what's built vs. designed, and
[JOURNAL.md](./JOURNAL.md) for a comparison of the two frontend
implementations.

- `backend/` — Node.js + Express + `ws` (TypeScript). Owns all document and
  operation state in memory; the frontend is a view onto it.
- `frontend/` — React + Vite (TypeScript). Ships **two** state-management
  implementations of the same UI, switchable at runtime — Zustand and
  Redux Toolkit + Redux Saga.

## Architecture at a glance

```
 Browser (either frontend impl)
   │  HTTP: start/confirm operations, fetch documents
   │  WS:   subscribe to channels, receive events
   ▼
 Vite dev server  ──proxy──▶  Express (backend/src/server.ts)
                                 │
                    ┌────────────┼────────────┐
                    ▼            ▼             ▼
              routes/*.ts   operations/    ws/hub.ts
              (HTTP layer)  approvePublish  (WebSocket
                             .ts            connections)
                             (orchestration)     │
                                 │                │
                                 ▼                ▼
                        store/documents.ts   ws/channels.ts
                        store/operations.ts  (append-only,
                        (in-memory state)     seq-numbered
                                               event log)
```

The core idea the whole system is built around: **every state change —
document edited, operation started, context fetched, conflict hit,
published — is an append-only, sequence-numbered event on a named channel**
(`ws/channels.ts`). The backend's HTTP routes only ever *cause* events;
clients only ever *observe* them over WebSocket, replaying whatever they
missed by resubscribing with the last sequence number they saw. That one
mechanism is what makes the LRO 1 modal react correctly to mid-flight edits,
survive a version conflict, and recover from a dropped connection — it's
the same code path in every case, not three different ones. See
[DESIGN.md](./DESIGN.md) for the full reasoning, the protocol spec, and the
alternatives considered and rejected.

On the frontend, everything **except** the state/effects layer is shared
between the two implementations: the API/WebSocket client (`src/api/`), the
presentational components (`src/components/`), the page shell
(`src/app/AppShell.tsx`), and even the WS-event interpretation logic
(`src/features/document/events.ts`). Only `src/features/document/zustand/`
vs. `src/features/document/redux-saga/` differ — see
[JOURNAL.md](./JOURNAL.md) for how each one handles the same job.

## Run it

From the repo root:

```
npm install        # installs root, backend, and frontend deps in one pass — see "install:all" below if this errors
npm run dev
```

This starts the backend on `:4000` and the frontend (Vite) on `:5173` with
one command. Open **http://localhost:5173**.

If `npm install` at the root doesn't cascade into `backend/` and
`frontend/` on your npm version, run:
```
npm run install:all
npm run dev
```

## Switching between frontend implementations

Both implementations share the same components, API client, and backend —
only the state/effects layer differs (see DESIGN.md §7).

- **Zustand** (default): http://localhost:5173/?impl=zustand
- **Redux Toolkit + Redux Saga**: http://localhost:5173/?impl=redux-saga

A link in the app header toggles between them. `npm run dev:zustand` /
`npm run dev:redux-saga` at the root start the stack and open directly into
one of them.

## The HTTP / WebSocket protocol

**HTTP:**
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/documents` | list documents |
| GET | `/api/documents/:id` | fetch one document |
| POST | `/api/documents/:id/operations/approve-publish` | start LRO 1; returns `{ operationId }` (202); 409 if the document already has an active operation |
| POST | `/api/operations/:id/confirm` | confirm with `{ versionSeen }`; conflict/success both observed over WebSocket, not the HTTP response |
| GET | `/api/operations/:id` | fetch an operation's current state + event log |

**WebSocket** (`ws://localhost:4000/ws`, proxied through Vite at `/ws` in
dev): one connection, multiplexed by channel. Full protocol write-up in
[DESIGN.md §2](./DESIGN.md#2-the-websocket-protocol).

```jsonc
// client -> server
{ "type": "subscribe", "channel": "operation:<id>", "sinceSeq": 0 }
{ "type": "unsubscribe", "channel": "operation:<id>" }

// server -> client
{ "type": "sync", "channel": "operation:<id>", "events": [ /* missed events */ ] }
{ "type": "event", "channel": "operation:<id>", "event": { "seq": 3, "type": "context_ready", "payload": {...}, "ts": 172... } }
```

Channels: `operation:<id>` (operation lifecycle) and `document:<id>`
(document edits/deletes). Both are append-only, seq-numbered logs — a client
resubscribing with `sinceSeq` gets exactly what it missed.

## Triggering mid-flight state changes for testing

Every document has a **Dev panel** in the UI with three buttons, backed by
dev-only endpoints:

| Button | Endpoint | Effect |
|---|---|---|
| Simulate edit | `POST /api/dev/documents/:id/simulate-edit` | bumps the document's title/version and broadcasts the change — use this while the Approve & Publish modal is open to see it update live |
| Simulate delete | `POST /api/dev/documents/:id/simulate-delete` | deletes the document; any non-terminal operation on it aborts with a `failed` event (`reason: "document_deleted"`), shown to the user in the modal |
| Force next conflict | `POST /api/dev/documents/:id/force-next-conflict` | one-shot flag — the *next* `confirm` call on that document is treated as a version conflict regardless of the version it's given, so you can deterministically exercise the conflict-retry loop without racing a real edit |

## Testing the version-conflict flow

Two ways:
1. **Deterministic:** click "Force next conflict" any time before confirming,
   then click Confirm — the modal will show the conflict banner and
   re-present fresh context.
2. **Organic:** open the modal on one browser tab, click "Simulate edit" from
   a second tab (or the dev panel of the other implementation, pointed at the
   same document), then confirm on the first tab with the now-stale version.

## Reconnect resumability (manual test)

Start an Approve & Publish flow, then in devtools kill the WebSocket
connection (Network tab → WS → right-click → Close, or just toggle
offline/online). `socketClient` auto-reconnects and resubscribes every
channel from its last-seen `seq` — the modal continues correctly instead of
getting stuck. Full-page-reload resumability is designed but not built; see
DESIGN.md §6.

## Automated tests

```
cd backend && npm run dev   # the suite below hits this real server directly, not a mock
cd frontend && npm test
```

`frontend/src/test/AppShell.lro1.test.tsx` renders the actual production
`AppShell` (both the Zustand and Redux+Saga controllers) with
`@testing-library/react` and drives it with real clicks against the live
backend over a real WebSocket — not a simulation of the app, the app itself.
It covers the full LRO 1 spec end to end: context fetch and modal, a
mid-flight edit updating the open modal, a forced version-conflict retry
loop, a successful publish, and a delete-triggered abort that still informs
the user before the document disappears from the view. Because it's an
integration test against one shared live backend, it claims one of the
three seed documents per test and needs a freshly-started backend (it will
fail confusingly, not silently, if a document is already mid-operation or
published from a previous run — just restart the backend).
