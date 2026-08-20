import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Document, PublishContext } from '../../../api/types'
import type { ApprovePublishModalState } from '../controller'
import { deriveContextFromDocument, type Conflict } from '../events'

export type DocState = {
  document?: Document
  loading: boolean
  activeOperationId: string | null
  pendingStart: boolean
  modal: ApprovePublishModalState
  pendingConflict?: Conflict
}

export type DocumentSliceState = { docs: Record<string, DocState> }
export type RootState = { document: DocumentSliceState }

const initialState: DocumentSliceState = { docs: {} }

function emptyDocState(): DocState {
  return { loading: true, activeOperationId: null, pendingStart: false, modal: { phase: 'closed' } }
}

function ensure(state: DocumentSliceState, documentId: string): DocState {
  if (!state.docs[documentId]) state.docs[documentId] = emptyDocState()
  return state.docs[documentId]
}

const documentSlice = createSlice({
  name: 'document',
  initialState,
  reducers: {
    ensureLoadedRequested(state, action: PayloadAction<string>) {
      ensure(state, action.payload)
    },
    startApprovePublishRequested(_state, _action: PayloadAction<string>) {},
    startPending(state, action: PayloadAction<string>) {
      ensure(state, action.payload).pendingStart = true
    },
    confirmApprovePublishRequested(_state, _action: PayloadAction<string>) {},
    modalCloseRequested(_state, _action: PayloadAction<string>) {},
    simulateEditRequested(_state, _action: PayloadAction<string>) {},
    simulateDeleteRequested(_state, _action: PayloadAction<string>) {},
    forceNextConflictRequested(_state, _action: PayloadAction<string>) {},

    documentLoaded(state, action: PayloadAction<{ documentId: string; document: Document }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.document = action.payload.document
      doc.loading = false
    },
    documentChanged(state, action: PayloadAction<{ documentId: string; document: Document }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.document = action.payload.document
      if (doc.modal.phase === 'open') {
        doc.modal = { ...doc.modal, context: deriveContextFromDocument(action.payload.document) }
      }
    },
    documentDeleted(state, action: PayloadAction<{ documentId: string }>) {
      ensure(state, action.payload.documentId).document = undefined
    },
    operationStarted(state, action: PayloadAction<{ documentId: string; operationId: string }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.activeOperationId = action.payload.operationId
      doc.pendingStart = false
      doc.modal = { phase: 'loading' }
    },
    startFailed(state, action: PayloadAction<{ documentId: string; message: string }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.pendingStart = false
      doc.modal = { phase: 'error', message: action.payload.message }
    },
    contextReady(state, action: PayloadAction<{ documentId: string; context: PublishContext }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.modal = { phase: 'open', context: action.payload.context, conflict: doc.pendingConflict }
      doc.pendingConflict = undefined
    },
    versionConflict(state, action: PayloadAction<{ documentId: string; conflict: Conflict }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.pendingConflict = action.payload.conflict
      doc.modal = { phase: 'loading' }
    },
    confirming(state, action: PayloadAction<string>) {
      ensure(state, action.payload).modal = { phase: 'confirming' }
    },
    succeeded(state, action: PayloadAction<{ documentId: string }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.modal = { phase: 'closed' }
      doc.activeOperationId = null
    },
    failed(state, action: PayloadAction<{ documentId: string; message: string }>) {
      const doc = ensure(state, action.payload.documentId)
      doc.modal = { phase: 'error', message: action.payload.message }
      doc.activeOperationId = null
    },
    modalClosed(state, action: PayloadAction<string>) {
      const doc = ensure(state, action.payload)
      doc.modal = { phase: 'closed' }
      doc.activeOperationId = null
    },
  },
})

export const documentActions = documentSlice.actions
export const documentReducer = documentSlice.reducer
