import { eventChannel, type EventChannel, type Task } from 'redux-saga'
import { call, cancel, fork, put, select, take, takeEvery } from 'redux-saga/effects'
import { api } from '../../../api/http'
import { socketClient } from '../../../api/ws'
import type { OperationEvent } from '../../../api/types'
import { interpretDocumentEvent, interpretOperationEvent } from '../events'
import { documentActions, type DocState, type RootState } from './slice'

type Action<T> = { type: string; payload: T }

const watchedDocuments = new Set<string>()
const operationTasks = new Map<string, Task>()

function subscribeChannel(channel: string): EventChannel<OperationEvent> {
  return eventChannel<OperationEvent>((emit) => socketClient.subscribe(channel, emit))
}

function* watchDocumentChannel(documentId: string) {
  const channel: EventChannel<OperationEvent> = yield call(subscribeChannel, `document:${documentId}`)
  try {
    while (true) {
      const event: OperationEvent = yield take(channel)
      const outcome = interpretDocumentEvent(event)
      if (outcome.kind === 'document_changed') {
        yield put(documentActions.documentChanged({ documentId, document: outcome.document }))
      } else if (outcome.kind === 'document_deleted') {
        yield put(documentActions.documentDeleted({ documentId }))
      }
    }
  } finally {
    channel.close()
  }
}

function* ensureLoadedSaga(action: Action<string>) {
  const documentId = action.payload
  if (watchedDocuments.has(documentId)) return
  watchedDocuments.add(documentId)

  const { body }: Awaited<ReturnType<typeof api.getDocument>> = yield call(api.getDocument, documentId)
  yield put(documentActions.documentLoaded({ documentId, document: body }))

  yield fork(watchDocumentChannel, documentId)
}

function* watchOperationChannel(documentId: string, operationId: string) {
  const channel: EventChannel<OperationEvent> = yield call(subscribeChannel, `operation:${operationId}`)
  try {
    while (true) {
      const event: OperationEvent = yield take(channel)
      const outcome = interpretOperationEvent(event)
      switch (outcome.kind) {
        case 'context_ready':
          yield put(documentActions.contextReady({ documentId, context: outcome.context }))
          break
        case 'version_conflict':
          yield put(documentActions.versionConflict({ documentId, conflict: outcome.conflict }))
          break
        case 'succeeded':
          yield put(documentActions.succeeded({ documentId }))
          return
        case 'failed':
          yield put(documentActions.failed({ documentId, message: outcome.message }))
          return
        default:
          break
      }
    }
  } finally {
    channel.close()
    operationTasks.delete(documentId)
  }
}

function* startApprovePublishSaga(action: Action<string>) {
  const documentId = action.payload
  const docState: DocState | undefined = yield select((s: RootState) => s.document.docs[documentId])
  if (docState?.pendingStart || docState?.activeOperationId) return
  yield put(documentActions.startPending(documentId))

  const { status, body }: Awaited<ReturnType<typeof api.startApprovePublish>> = yield call(
    api.startApprovePublish,
    documentId,
  )
  if (status !== 202) {
    yield put(documentActions.startFailed({ documentId, message: body.message ?? 'Could not start operation' }))
    return
  }
  yield put(documentActions.operationStarted({ documentId, operationId: body.operationId }))
  const task: Task = yield fork(watchOperationChannel, documentId, body.operationId)
  operationTasks.set(documentId, task)
}

function* confirmApprovePublishSaga(action: Action<string>) {
  const documentId = action.payload
  const docState: DocState | undefined = yield select((s: RootState) => s.document.docs[documentId])
  if (!docState?.activeOperationId || docState.modal.phase !== 'open') return

  const versionSeen = docState.modal.context.version
  yield put(documentActions.confirming(documentId))
  yield call(api.confirmApprovePublish, docState.activeOperationId, versionSeen)
}

function* closeModalSaga(action: Action<string>) {
  const documentId = action.payload
  const task = operationTasks.get(documentId)
  if (task) {
    yield cancel(task)
    operationTasks.delete(documentId)
  }
  yield put(documentActions.modalClosed(documentId))
}

function* simulateEditSaga(action: Action<string>) {
  yield call(api.simulateEdit, action.payload)
}

function* simulateDeleteSaga(action: Action<string>) {
  yield call(api.simulateDelete, action.payload)
}

function* forceNextConflictSaga(action: Action<string>) {
  yield call(api.forceNextConflict, action.payload)
}

export function* documentRootSaga() {
  yield takeEvery(documentActions.ensureLoadedRequested.type, ensureLoadedSaga)
  yield takeEvery(documentActions.startApprovePublishRequested.type, startApprovePublishSaga)
  yield takeEvery(documentActions.confirmApprovePublishRequested.type, confirmApprovePublishSaga)
  yield takeEvery(documentActions.modalCloseRequested.type, closeModalSaga)
  yield takeEvery(documentActions.simulateEditRequested.type, simulateEditSaga)
  yield takeEvery(documentActions.simulateDeleteRequested.type, simulateDeleteSaga)
  yield takeEvery(documentActions.forceNextConflictRequested.type, forceNextConflictSaga)
}
