import { useEffect } from 'react'
import { create } from 'zustand'
import { api } from '../../../api/http'
import { socketClient } from '../../../api/ws'
import type { Document, OperationEvent } from '../../../api/types'
import type { ApprovePublishModalState, UseDocumentController } from '../controller'
import { deriveContextFromDocument, interpretDocumentEvent, interpretOperationEvent, type Conflict } from '../events'

type DocState = {
  document?: Document
  loading: boolean
  activeOperationId: string | null
  pendingStart: boolean
  modal: ApprovePublishModalState
  pendingConflict?: Conflict
  unsubscribeOperation?: () => void
}

function emptyDocState(): DocState {
  return { loading: true, activeOperationId: null, pendingStart: false, modal: { phase: 'closed' } }
}

type Store = {
  docs: Record<string, DocState>
  ensureLoaded: (documentId: string) => void
  startApprovePublish: (documentId: string) => void
  confirmApprovePublish: (documentId: string) => void
  closeModal: (documentId: string) => void
  simulateEdit: (documentId: string) => void
  simulateDelete: (documentId: string) => void
  forceNextConflict: (documentId: string) => void
}

export const useDocumentStore = create<Store>()((set, get) => {
  function patch(documentId: string, partial: Partial<DocState>) {
    set((s) => ({
      docs: { ...s.docs, [documentId]: { ...(s.docs[documentId] ?? emptyDocState()), ...partial } },
    }))
  }

  function handleDocumentEvent(documentId: string, event: OperationEvent) {
    const outcome = interpretDocumentEvent(event)
    if (outcome.kind === 'document_changed') {
      const modal = get().docs[documentId]?.modal
      const nextModal: ApprovePublishModalState =
        modal?.phase === 'open'
          ? { ...modal, context: deriveContextFromDocument(outcome.document) }
          : (modal ?? { phase: 'closed' })
      patch(documentId, { document: outcome.document, modal: nextModal })
    } else if (outcome.kind === 'document_deleted') {
      patch(documentId, { document: undefined })
    }
  }

  function handleOperationEvent(documentId: string, event: OperationEvent) {
    const outcome = interpretOperationEvent(event)
    switch (outcome.kind) {
      case 'context_ready': {
        const pending = get().docs[documentId]?.pendingConflict
        patch(documentId, {
          modal: { phase: 'open', context: outcome.context, conflict: pending },
          pendingConflict: undefined,
        })
        break
      }
      case 'version_conflict': {
        patch(documentId, { pendingConflict: outcome.conflict, modal: { phase: 'loading' } })
        break
      }
      case 'submitted': {
        patch(documentId, { modal: { phase: 'confirming' } })
        break
      }
      case 'succeeded': {
        get().docs[documentId]?.unsubscribeOperation?.()
        patch(documentId, { modal: { phase: 'closed' }, activeOperationId: null, unsubscribeOperation: undefined })
        break
      }
      case 'failed': {
        patch(documentId, { modal: { phase: 'error', message: outcome.message }, activeOperationId: null })
        break
      }
    }
  }

  return {
    docs: {},

    ensureLoaded: (documentId) => {
      if (get().docs[documentId]) return
      patch(documentId, emptyDocState())

      api.getDocument(documentId).then(({ body }) => {
        patch(documentId, { document: body, loading: false })
      })

      socketClient.subscribe(`document:${documentId}`, (event) => handleDocumentEvent(documentId, event))
    },

    startApprovePublish: (documentId) => {
      const current = get().docs[documentId]
      if (current?.pendingStart || current?.activeOperationId) return
      patch(documentId, { pendingStart: true })

      api.startApprovePublish(documentId).then(({ status, body }) => {
        if (status !== 202) {
          patch(documentId, {
            pendingStart: false,
            modal: { phase: 'error', message: body.message ?? 'Could not start operation' },
          })
          return
        }
        const operationId = body.operationId
        const unsubscribeOperation = socketClient.subscribe(`operation:${operationId}`, (event) =>
          handleOperationEvent(documentId, event),
        )
        patch(documentId, {
          pendingStart: false,
          activeOperationId: operationId,
          modal: { phase: 'loading' },
          unsubscribeOperation,
        })
      })
    },

    confirmApprovePublish: (documentId) => {
      const docState = get().docs[documentId]
      if (!docState?.activeOperationId || docState.modal.phase !== 'open') return
      const versionSeen = docState.modal.context.version
      patch(documentId, { modal: { phase: 'confirming' } })
      void api.confirmApprovePublish(docState.activeOperationId, versionSeen)
    },

    closeModal: (documentId) => {
      get().docs[documentId]?.unsubscribeOperation?.()
      patch(documentId, { modal: { phase: 'closed' }, activeOperationId: null, unsubscribeOperation: undefined })
    },

    simulateEdit: (documentId) => void api.simulateEdit(documentId),
    simulateDelete: (documentId) => void api.simulateDelete(documentId),
    forceNextConflict: (documentId) => void api.forceNextConflict(documentId),
  }
})

export const useDocumentController: UseDocumentController = (documentId) => {
  const ensureLoaded = useDocumentStore((s) => s.ensureLoaded)
  useEffect(() => {
    ensureLoaded(documentId)
  }, [documentId, ensureLoaded])

  const docState = useDocumentStore((s) => s.docs[documentId])
  const startApprovePublish = useDocumentStore((s) => s.startApprovePublish)
  const confirmApprovePublish = useDocumentStore((s) => s.confirmApprovePublish)
  const closeModal = useDocumentStore((s) => s.closeModal)
  const simulateEdit = useDocumentStore((s) => s.simulateEdit)
  const simulateDelete = useDocumentStore((s) => s.simulateDelete)
  const forceNextConflict = useDocumentStore((s) => s.forceNextConflict)

  return {
    viewModel: {
      document: docState?.document,
      loading: docState?.loading ?? true,
      modal: docState?.modal ?? { phase: 'closed' },
    },
    actions: {
      startApprovePublish: () => startApprovePublish(documentId),
      confirmApprovePublish: () => confirmApprovePublish(documentId),
      closeModal: () => closeModal(documentId),
      simulateEdit: () => simulateEdit(documentId),
      simulateDelete: () => simulateDelete(documentId),
      forceNextConflict: () => forceNextConflict(documentId),
    },
  }
}
