# JOURNAL.md

Notes from building LRO 1 (Approve and Publish) twice against the same
backend and shared UI/API layer: once in Zustand, once in Redux Toolkit +
Redux Saga. Both implementations satisfy the exact same contract
(`frontend/src/features/document/controller.ts`'s `UseDocumentController`),
so this is as close to a controlled comparison as this scope allows — same
components, same WebSocket client, same events in, same events out. What
varies is entirely the state/effects layer.

## Zustand

The whole implementation is one file, `zustand/store.ts`. A single store
keyed by `documentId`, plus plain functions (`startApprovePublish`,
`confirmApprovePublish`, ...) that call the HTTP API, subscribe to
`socketClient`, and `set()` the result directly. There's no separation
between "reducer" and "effect" — the function that starts the operation is
the same function that decides what state that produces.

**Where it helped:** the happy path reads top to bottom exactly like the
spec describes it. `startApprovePublish` calls the endpoint, gets an
`operationId`, subscribes, done — no jumping between files to trace one user
action. Adding the mid-flight-edit handling (`handleDocumentEvent` merging
new document fields into an open modal) was a five-minute addition because
it's just another branch in the same event switch, touching the same `set()`
mechanism as everything else.

**Where it fought me:** cleanup. Each subscription (`socketClient.subscribe`)
returns an unsubscribe function, and *something* has to own it long enough
to call it later (e.g. when the operation succeeds, or the user closes the
modal). Zustand's state is just a plain object, so the "owner" ended up
being the state object itself — `unsubscribeOperation?: () => void` living
next to `document` and `modal` in `DocState`. That works, but it means the
store holds non-serializable function references as state, which is a code
smell the moment you think about time-travel debugging or persisting the
store — neither of which this app needs, but it's the kind of thing that
bites later in a bigger app. There's no structured-concurrency primitive to
reach for instead; you'd have to build one.

## Redux Toolkit + Redux Saga

Four files instead of one: `slice.ts` (state shape + pure reducers),
`sagas.ts` (all async orchestration), `store.ts` (wiring), and
`useDocumentController.ts` (the adapter to the shared contract). The slice
distinguishes "Requested" actions (user/UI intent — `startApprovePublishRequested`,
`modalCloseRequested`) from "fact" actions the saga dispatches in response to
server/WS events (`contextReady`, `succeeded`, `failed`). Reducers only ever
handle facts; sagas are the only thing that turns an intent into a fact.

**Where it helped:** cancellation. When the user closes the modal, the saga
layer just does `cancel(operationTasks.get(documentId))` — redux-saga's
`fork`/`cancel` is *exactly* the "stop this in-flight watcher, run its
cleanup" primitive the Zustand version had to fake with a stored closure.
This is the one place in the whole exercise where reaching for Saga felt
like using the tool it was built for rather than paying its ceremony tax:
"a user-driven action should cancel a running async process" is close to
Saga's entire reason to exist. The intent/fact action split also paid off
immediately in navigability — grepping for `Requested` finds every user
action; grepping the reducer finds every possible state transition. That's
a real property for someone unfamiliar with the code to lean on, in a way
"read the one function" isn't once the function gets big.

**Where it fought me:** TypeScript. `yield call(fn)` and `yield select(...)`
are untyped by default — the effect creators don't know what `fn` returns,
so every call site needs a manual cast
(`const x: Awaited<ReturnType<typeof api.getDocument>> = yield call(api.getDocument, id)`)
or you silently get `any` flowing through your saga. The ecosystem answer is
a separate library (`typed-redux-saga`) that swaps `yield` for `yield*` —
I deliberately didn't pull it in, to keep the dependency list honest about
what "Redux Toolkit + Redux Saga" means out of the box, but it means the
saga file has more type-noise than the slice or the Zustand store. This is
a real, current friction point, not a hypothetical one — I hit it on the
very first `yield call` and on every one after.

Also, more moving parts for the same feature: the same "confirm" click
touches a `Requested` action, a saga case, a `select`, a `put`, and a
reducer case, versus one function call and one `set()` in the Zustand
version. None of it is *hard*, but it's a lot of scaffolding for a feature
this size, and it would look identical for a much bigger feature — the
ceremony doesn't scale down.

## Recommendation

For a real codebase, I'd default to something in Zustand's weight class —
not necessarily Zustand specifically, but a minimal store where effects and
state updates can live next to each other — for most features, most of the
time. The directness is worth more than the structure until a feature
actually needs the structure.

But this assignment's premise (server-owned, multi-stage, cancellable,
resumable async operations) is precisely the case where Saga's task model
stops being ceremony and starts being the feature. If I were building a
document app like this one for real, I'd reach for the lighter tool for the
bulk of the app (forms, navigation, simple CRUD) and Saga specifically for
the LRO-orchestration slice — not as a blanket choice for the whole
codebase, but as the right tool scoped to the module that's actually about
long-running async coordination. Redux's ecosystem maturity (devtools,
time-travel, the reducer/action-log discipline) is also worth something on
a team where "what happened and why" needs to be answerable by someone who
didn't write the code — which is a real argument for Saga's explicitness
even where it's more verbose than it needs to be for a feature this small.
