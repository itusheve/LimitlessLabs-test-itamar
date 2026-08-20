import { useEffect, useState } from 'react'
import { api } from '../api/http'
import { createLogger } from '../api/logger'
import { ApprovePublishModal } from '../components/ApprovePublishModal'
import { DevPanel } from '../components/DevPanel'
import { DocumentCard } from '../components/DocumentCard'
import type { UseDocumentController } from '../features/document/controller'

const logger = createLogger('app')

type Props = {
  useDocumentController: UseDocumentController
  implName: string
}

export function AppShell({ useDocumentController, implName }: Props) {
  const [documentIds, setDocumentIds] = useState<string[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    api
      .listDocuments()
      .then(({ body }) => {
        setDocumentIds(body.map((d) => d.id))
        setSelectedId((current) => current ?? body[0]?.id ?? null)
      })
      .catch((err: unknown) => {
        logger.warn('failed to load document list', { error: err instanceof Error ? err.message : String(err) })
        setListError('Could not load documents. Is the backend running?')
      })
  }, [])

  return (
    <div className="max-w-2xl mx-auto px-5 py-10 pb-20 font-sans text-slate-900">
      <header className="flex justify-between items-center mb-7">
        <h1 className="text-2xl font-bold tracking-tight m-0">Documents</h1>
        <ImplSwitcher current={implName} />
      </header>

      {listError && (
        <p className="bg-red-50 text-red-600 border border-red-200 rounded-md px-3.5 py-2.5 text-sm mb-4">
          {listError}
        </p>
      )}

      <nav className="flex gap-2 mb-6">
        {documentIds.map((id) => (
          <button
            key={id}
            onClick={() => setSelectedId(id)}
            disabled={id === selectedId}
            className="text-sm font-medium px-3.5 py-2 rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:border-indigo-600 hover:text-indigo-600 disabled:bg-slate-900 disabled:border-slate-900 disabled:text-white cursor-pointer disabled:cursor-default"
          >
            {id}
          </button>
        ))}
      </nav>

      {selectedId && (
        <DocumentPanel key={selectedId} documentId={selectedId} useDocumentController={useDocumentController} />
      )}
    </div>
  )
}

function DocumentPanel({
  documentId,
  useDocumentController,
}: {
  documentId: string
  useDocumentController: UseDocumentController
}) {
  const { viewModel, actions } = useDocumentController(documentId)

  if (viewModel.loading) {
    return <p className="text-slate-500 text-sm">Loading…</p>
  }

  if (!viewModel.document && viewModel.modal.phase === 'closed') {
    return <p className="text-slate-500 text-sm">This document was deleted.</p>
  }

  return (
    <>
      {viewModel.document && (
        <>
          <DocumentCard document={viewModel.document} onApprovePublish={actions.startApprovePublish} />
          <DevPanel
            onSimulateEdit={actions.simulateEdit}
            onSimulateDelete={actions.simulateDelete}
            onForceNextConflict={actions.forceNextConflict}
          />
        </>
      )}
      <ApprovePublishModal
        modal={viewModel.modal}
        onConfirm={actions.confirmApprovePublish}
        onClose={actions.closeModal}
      />
    </>
  )
}

function ImplSwitcher({ current }: { current: string }) {
  const other = current === 'zustand' ? 'redux-saga' : 'zustand'
  return (
    <a
      href={`?impl=${other}`}
      className="text-[13px] text-slate-500 no-underline border border-slate-200 px-3 py-1.5 rounded-full bg-white transition-colors hover:border-indigo-600 hover:text-indigo-600"
    >
      <strong className="text-slate-900">{current}</strong> · switch to {other}
    </a>
  )
}
