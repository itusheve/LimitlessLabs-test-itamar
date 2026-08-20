# DESIGN.md

This covers the whole system — what's built (LRO 1: Approve and Publish, both
frontend implementations, the shared backend and WebSocket protocol) and what
isn't (LRO 2: Spell Check; exhaustive resumability testing), per the
assignment's instruction to document the parts left incomplete as carefully
as the parts built.

## 1. How LRO state is owned and persisted on the server

Two in-memory `Map`s: `documents` (current state of each document) and
`operations` (one entry per LRO, keyed by a UUID). Neither uses a database —
allowed by the brief, and the actual persistence mechanism that matters here
is the **event log**, not the storage engine.

Every state change to a document or an operation is expressed as an
append-only, per-channel, sequence-numbered event
(`backend/src/ws/channels.ts`):

```ts
type OperationEvent = { seq: number; type: string; payload: unknown; ts: number }
```

Two kinds of channels exist:
- `operation:<id>` — the operation's own lifecycle: `started`, `context_ready`,
  `version_conflict`, `submitted`, `succeeded`, `failed`, `cancelled`.
- `document:<id>` — background changes to a document: `document_changed`,
  `document_deleted`.

The `Operation` object (`status`, etc.) is a **derived cache** of "the last
event that mattered," recomputed from the append as it happens
(`store/operations.ts`'s `STATUS_BY_EVENT` table). The event log, not the
derived `status` field, is the source of truth — this is what makes
reconnect convergence and mid-flight modal updates fall out of the same
mechanism instead of needing bespoke code (see §2).

## 2. The WebSocket protocol

One WebSocket connection per client, multiplexed by channel name.

Client → server:
```json
{ "type": "subscribe", "channel": "operation:<id>", "sinceSeq": 0 }
{ "type": "unsubscribe", "channel": "operation:<id>" }
```
Server → client:
```json
{ "type": "sync", "channel": "operation:<id>", "events": [ ... ] }
{ "type": "event", "channel": "operation:<id>", "event": { "seq": 3, "type": "context_ready", "payload": {...}, "ts": 172... } }
```

On `subscribe`, the server immediately replies with a `sync` message
containing every event on that channel with `seq > sinceSeq` (§`ws/hub.ts`),
then streams new events live as `event` messages. A client that has never
subscribed sends `sinceSeq: 0` and gets the full history; a reconnecting
client sends the last `seq` it applied and gets exactly what it missed,
nothing more, nothing duplicated.

**How a reconnecting client converges to a correct view:** the frontend's
`socketClient` (`frontend/src/api/ws.ts`) tracks `lastSeq` per channel and
resubscribes every channel it cares about as soon as the socket reopens
(auto-reconnect with a 1s backoff on close). Because `sync` and `event`
payloads are handled through the same `dispatch()` path, and that path drops
any event with `seq <= lastSeq`, replay is naturally idempotent — a client
can be handed the same event twice (e.g. a `sync` that races a live `event`)
and it's a no-op the second time. This is the whole resumability story for
anything already wired to the event-log pattern; LRO 1 gets it for free, and
LRO 2 would too (see §5).

This protocol shape is why LRO 1's mid-flight requirement — "state changes
may arrive over WebSocket while the modal is open; reflect them, or abort if
they invalidate the operation" — didn't need special-casing: the modal just
renders off the `document:<id>` and `operation:<id>` channels like everything
else. A document edit while the modal is open arrives as a normal
`document_changed` event; the client re-derives the modal's context fields
from it. A document delete arrives as `document_deleted`, and the *server*
(not the client) is the one that decides this invalidates the operation —
it appends a `failed` event with `reason: "document_deleted"` to the
operation's own log if that operation is currently `awaiting_confirmation`.
The client never has to guess "is this still valid" — it's told.

## 3. Cancellation

**Not built for LRO 1** — the assignment doesn't call for LRO 1 to be
cancellable (it's short: fetch context, confirm, publish), and there's no
long-running work to interrupt once you're past the context-fetch stage.
Closing the modal before confirming just stops the client from watching; the
operation is abandoned in `awaiting_confirmation` server-side. That's a real
gap for a production system (an orphaned operation keeps the document
"locked" via `activeOperationId` — see §4) but harmless for this exercise's
in-memory, single-run scope, and cheap to close later (see §5's cancel
endpoint sketch, which would apply equally to an abandoned LRO 1).

**Designed but not built for LRO 2**, where cancellation is a real
requirement:
- `POST /api/operations/:id/cancel` marks the operation `cancelled` and
  appends a `cancelled` event — same event-log path as every other
  transition, so subscribers observe it exactly like any other stage change.
- The stage loop driving LRO 2 (tokenize → check → suggest, each an
  `await sleep(...)`) checks `operation.status !== 'cancelled'` before
  starting each stage and bails out immediately if it's been cancelled,
  rather than an in-flight timer being force-killed. This is deliberately
  cooperative rather than preemptive: the "unit of work" between checks is a
  single stage, which is small enough that latency-to-cancel is a few hundred
  ms at worst, and it avoids the complexity of actually aborting a timer/async
  chain mid-flight.
- Propagation is push, not poll: cancellation is a normal event on the
  `operation:<id>` channel, so every subscribed client (not just the one that
  clicked Cancel) sees it the same way it sees progress.

## 4. Concurrent-execution policy

**Chosen: serialize per document.** A document may have at most one active
(non-terminal) operation at a time. Enforced in
`operations/approvePublish.ts`'s `startApprovePublish`: it scans for an
existing non-terminal operation on the same `documentId` and returns 409 if
one exists.

To make this *visible*, not just enforced — the assignment requires the user
be able to understand the policy from the UI, not just get rejected by it —
the document itself carries `activeOperationId: string | null`, set when an
operation starts and cleared when it reaches a terminal state
(`approvePublish.ts`). This is broadcast on the ordinary `document:<id>`
channel like any other document field, so **every** client watching that
document — including a second browser tab, or a reviewer running both
frontend implementations side by side — sees the "Approve and Publish"
button disable itself the moment *anyone* starts an operation on it, not just
the client that started it.

**Rejected alternative 1 — serialize per user.** Simpler bookkeeping (one
flag per user instead of a per-document scan), but unrelated documents
would block each other for no reason a user could intuit from the UI. Given
this app's whole premise is "multiple users interact with the same
document," per-user serialization solves a problem that doesn't exist here
(cross-document contention) while not actually simplifying the part that
does (same-document contention).

**Rejected alternative 2 — fully concurrent, no restriction.** Closer to
what a mature system would eventually want (e.g. spell-check running while
publish is pending, as long as spell-check doesn't touch fields publish
cares about), but it means reasoning about interleavings between two LROs
mutating the same document — e.g. what does "the version you were shown"
mean if spell-check also touches `version`. That's a real design problem,
but not one this assignment is testing, and solving it well needs a
field-level (not document-level) conflict model that's out of scope here.
Per-document serialization sidesteps the question entirely and is easy to
explain in one sentence in the UI.

**Trade-off accepted:** the active-operation check is a linear scan over all
operations (`getActiveOperationForDocument`). Fine at this scale (a handful
of in-flight operations); a real deployment would maintain a
`Map<documentId, operationId>` index instead. Also, an abandoned
`awaiting_confirmation` operation (§3) permanently locks its document until
server restart — acceptable for a take-home, not for production.

## 5. What I would have built for LRO 2 (Spell Check)

Same event-log/channel pattern as LRO 1, since that's precisely what it was
designed to generalize to:

- `POST /api/documents/:id/operations/spell-check` creates an operation of
  type `spell_check`, kicks off a stage sequence
  (`tokenize` → `check` → `suggest`), each stage `await sleep(...)`-ing for a
  second or two (mocked latency, per the brief) before appending a
  `stage_changed` event with `{ stage, progress }`.
- Progress is percentage **and** stage name in the same event — cheap to
  include both, and it lets the two frontend implementations choose which to
  render without a protocol round-trip either way.
- On completion, a `result` event carries `{ issues: [{ word, position,
  suggestions }] }` — fully mocked (a fixed dictionary check against a
  hardcoded word list), since the brief is explicit that spell-checking
  fidelity isn't what's evaluated.
- Cancellation as described in §3.
- **Concurrency integration:** spell-check participates in the same
  per-document `activeOperationId` lock as publish. I'd revisit whether that's
  too strict once both exist side by side — LRO 1 was the priority to get to
  full confidence, so this stayed a design rather than code.

No protocol change is required to add this — `operation:<id>` /
`document:<id>` channels, `sync`/`event` messages, and the frontend
`socketClient` are all already generic over event `type`/`payload`. The
frontend work would be: a second modal-like component (or inline progress
bar) per implementation, following the same "server event → state → view"
shape already established for the publish modal.

## 6. Resumability after disconnect — what's built vs. what's designed

**Built:** the event-log + `sinceSeq` resubscription mechanism (§2) is
already sufficient for a client that drops its WebSocket mid-operation and
reconnects *while still holding its in-memory app state* (e.g. flaky wifi,
brief network blip) — `socketClient`'s auto-reconnect resubscribes every
channel it was watching, from exactly where it left off, and verified by
hand (kill/restart the WS connection mid-flow; the modal keeps advancing
correctly, see README's testing section).

**Not built:** full resumability across a **page reload** (not just a socket
drop) — i.e., the user hits refresh while the Approve & Publish modal is
open, and on reload the app should reopen the same modal showing the
operation's current state, not just start clean. The gap specifically:
nothing yet persists "which operationId was I watching" outside of
in-memory React state. The `activeOperationId` I added to the `Document`
model (§4) means the **button** already reflects reality correctly after a
reload (it's derived from the document, which is always freshly fetched) —
what's missing is the app automatically reopening the modal against that
operation.

**What I'd build:** on `startApprovePublish`, write `{ documentId,
operationId }` to `localStorage`. On app load, for the currently-viewed
document, check `document.activeOperationId` — if it's non-null and matches
a locally-remembered operation, immediately subscribe to
`operation:<id>` with `sinceSeq: 0` (deliberately 0, not a remembered seq,
since we don't know what we've already rendered post-reload) and replay the
full event log through the same reducer/store logic that handles live
events, landing the modal in the correct phase (`open`, `confirming`, etc.)
purely by replaying history through existing state-transition code — no
new state-reconstruction logic needed, which is the main reason I designed
the event log the way I did rather than, say, a snapshot-only server (see
§7, alternative 2).

**Rejected alternative — periodic snapshot instead of event log.** A
snapshot (server just hands back "current state" on resubscribe, no history)
is simpler to implement and would satisfy the *reconnect* case just as well.
It doesn't naturally solve "reopen the modal after reload with the right
banner" (§ above) — you'd need to snapshot the *modal's* derived state
specifically, not just the document/operation, and that derived state isn't
something the server should own (it's a client rendering concern, e.g. "show
the conflict banner"). Replaying real events through the same client
reducers that already build that derived state avoids a second, parallel
state-reconstruction code path. The cost: an unbounded in-memory event log
per operation. Irrelevant at this scale (operations are short-lived, single
digits of events each); a production system would compact/truncate logs for
long-lived or high-frequency channels.

## 7. Alternative designs considered and rejected (parts I did build)

**WebSocket library — raw `ws` vs. `socket.io`.** Chose raw `ws` with a
hand-rolled JSON protocol. `socket.io` gives you reconnection and rooms for
free, but it has its own reconnection/session semantics (it wants to own
"did we reconnect," acking, etc.) that would either duplicate or fight the
`sinceSeq`-based resumability model this system needs — I'd be negotiating
between two reconnection stories instead of owning one. Raw `ws` costs maybe
80 lines of hub code (`ws/hub.ts` + `ws/channels.ts`) in exchange for there
being exactly one source of truth for "what did the client miss," which is
also easier to defend line-by-line in a walkthrough than a library's
internals.

**Frontend layout — single app with a runtime switch vs. a monorepo.** Both
implementations live in one Vite app (`src/features/document/{zustand,
redux-saga}`), switched via `?impl=` query param, rather than as separate
workspace packages. A monorepo (npm/pnpm workspaces, separate `apps/*`) would
give cleaner dependency isolation between the two implementations and is
probably what I'd reach for if this graduated into a real multi-team
project. For a take-home meant to be reviewed by running one command and
flipping a query param, the single-app approach means `npm run dev` boots
everything once, and a reviewer can compare both implementations in the same
browser session without restarting anything — the switch is genuinely a
runtime concern (which store/saga layer is live), not a build-time or
deployment concern, so I didn't want to pay monorepo tooling overhead to
express that.

**Backend types duplicated in the frontend vs. a shared package.**
`frontend/src/api/types.ts` is a hand-kept duplicate of `backend/src/types.ts`
rather than an imported shared module. Consequence of the same non-monorepo
decision above — a shared package is the correct fix once this is a real
project with CI to catch drift; for this scope, the type surface is small
(one document shape, one event envelope) and duplication is honestly less
risk than adding cross-package build tooling for four fields.

**Version-conflict handling — reuse the same operation vs. start a new
one.** On conflict, the server appends `version_conflict` then a fresh
`context_ready` to the *same* operation, rather than terminating it and
making the client call `approve-publish` again. This keeps one operation
identity for the whole "try, get corrected, try again" user journey (matches
the brief's wording — "the operation refetches context and re-presents the
modal") and means the client-side state machine has one fewer branch: it
always just reacts to `context_ready`, whether that's the first one or a
retry.

## 8. Trade-offs accepted

- **In-memory only, no persistence across server restart.** Allowed
  explicitly by the brief. Means the event log itself is also the only
  audit trail — acceptable for a take-home, not for a real document system
  (I'd want operations durably logged regardless of resumability).
- **No auth / single implicit actor.** There's no login; "multiple users"
  is represented only by `approvers`/`subscribers` string lists on the
  document, not real sessions. Good enough to demonstrate the LRO mechanics
  the assignment is actually testing; not good enough to ship.
- **Dev endpoints are unguarded** (`/api/dev/*` has no environment check).
  Deliberate for a take-home meant to be poked at by a reviewer; a real
  deployment would 404 or 401 these outside development.
- **Client-local operation tracking, not fully resumable across reload**
  (§6) — accepted as the "strongly preferred, may be left incomplete" item
  the brief explicitly allows, with the concrete plan above for closing it.

## 9. Observability

Since the event log (§1) is already the single choke point every state
transition passes through, `ws/channels.ts`'s `appendEvent` is also the
single place that logs one — every `started`/`context_ready`/
`version_conflict`/.../`document_changed` gets an `event.appended` log line
for free, with no call sites to remember to instrument. The rest of the
backend follows the same "log at the seam, not in the business logic"
principle: `server.ts` has one request-logging middleware (method, path,
status, duration, a `requestId` echoed back as `x-request-id` for
correlating a client-visible failure with server logs) and one centralized
error-handling middleware, rather than each route handler doing its own
try/catch and its own logging. Route handlers (`routes/*.ts`) now just throw
`HttpError` and let Express's built-in synchronous-throw handling forward
it — no hand-rolled `asyncHandler` wrapper is needed, since none of the
handlers are actually `async` and plain Express already forwards
synchronous throws to error middleware. `ws/hub.ts` logs connection
open/close and subscribe/unsubscribe (with replayed-event counts), which is
what makes the resumability behavior in §2 and §6 actually verifiable from
logs alone, not just by trusting the code. All logs are structured
single-line JSON (`logger.ts`) rather than free-text `console.log`, so
they're greppable/parseable without a real log pipeline. The frontend's
`socketClient` mirrors this at a smaller scale — connect/subscribe/
reconnect are logged client-side, which is what makes the reconnect
behavior in the README's manual test actually observable in devtools
instead of a black box.

## 10. A crash found and fixed during review

Worth recording since it's exactly the kind of race the event-driven design
in §1–§2 is supposed to make safe, and this one wasn't: `startApprovePublish`
and the version-conflict retry both schedule a `setTimeout` that later calls
`sendContext`, which reads the document again. If the document was deleted
(via the dev panel, mid-window) before that timer fired, `sendContext` threw
`HttpError(404, ...)` from inside a bare `Timeout` callback — no request
handler on the stack to catch it, so it was an unhandled exception that
**killed the whole Node process**, taking down every connected client's
session, not just the one that triggered it. Reproduced directly: start an
operation, delete its document inside the 600ms window, the server crashes.

The fix: `sendContext` now checks that the operation is still non-terminal
and the document still exists before doing anything, and degrades to
appending a `failed` event (`reason: "document_deleted"`) instead of
throwing when it doesn't — the same outcome `deleteDocument` already
produces for the case where the document is invalidated while the operation
is `awaiting_confirmation`. Between the two, every point in the operation's
lifecycle where the document can disappear out from under it now converges
on the same clean failure path, and neither can double-fire (the terminal-
status check in `sendContext` is what prevents that). The same defensive
pattern was applied to the WS hub's per-socket `error` events, which `ws`
throws on by default if unhandled — anything running outside a request's
call stack has no caller to hand an exception to, so it has to handle its
own failures.
