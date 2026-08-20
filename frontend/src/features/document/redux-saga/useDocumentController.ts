import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { UseDocumentController } from '../controller'
import { documentActions, type RootState } from './slice'
import type { AppDispatch } from './store'

export const useDocumentController: UseDocumentController = (documentId) => {
  const dispatch = useDispatch<AppDispatch>()

  useEffect(() => {
    dispatch(documentActions.ensureLoadedRequested(documentId))
  }, [documentId, dispatch])

  const docState = useSelector((s: RootState) => s.document.docs[documentId])

  return {
    viewModel: {
      document: docState?.document,
      loading: docState?.loading ?? true,
      modal: docState?.modal ?? { phase: 'closed' },
    },
    actions: {
      startApprovePublish: () => dispatch(documentActions.startApprovePublishRequested(documentId)),
      confirmApprovePublish: () => dispatch(documentActions.confirmApprovePublishRequested(documentId)),
      closeModal: () => dispatch(documentActions.modalCloseRequested(documentId)),
      simulateEdit: () => dispatch(documentActions.simulateEditRequested(documentId)),
      simulateDelete: () => dispatch(documentActions.simulateDeleteRequested(documentId)),
      forceNextConflict: () => dispatch(documentActions.forceNextConflictRequested(documentId)),
    },
  }
}
