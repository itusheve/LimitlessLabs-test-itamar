import type { Document, PublishContext } from '../../api/types'

export type ApprovePublishModalState =
  | { phase: 'closed' }
  | { phase: 'loading' }
  | { phase: 'open'; context: PublishContext; conflict?: { versionSeen: number; currentVersion: number } }
  | { phase: 'confirming' }
  | { phase: 'error'; message: string }

export type DocumentViewModel = {
  document: Document | undefined
  loading: boolean
  modal: ApprovePublishModalState
}

export type DocumentActions = {
  startApprovePublish: () => void
  confirmApprovePublish: () => void
  closeModal: () => void
  simulateEdit: () => void
  simulateDelete: () => void
  forceNextConflict: () => void
}

export type DocumentController = {
  viewModel: DocumentViewModel
  actions: DocumentActions
}

export type UseDocumentController = (documentId: string) => DocumentController
