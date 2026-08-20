import type { Document } from '../api/types'

type Props = {
  document: Document
  onApprovePublish: () => void
}

export function DocumentCard({ document, onApprovePublish }: Props) {
  const hasActiveOperation = document.activeOperationId !== null
  const disabled = hasActiveOperation || document.status === 'published'

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
      <div className="flex justify-between items-start gap-3 mb-2">
        <h2 className="text-lg font-semibold m-0">{document.title}</h2>
        <span
          className={`text-[11px] font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full shrink-0 ${
            document.status === 'published' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {document.status}
        </span>
      </div>
      <p className="text-slate-500 text-sm leading-relaxed mb-4">{document.body}</p>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-x-4 gap-y-2 mb-5 px-4 py-3 bg-slate-50 rounded-md text-[13px]">
        <div>
          <dt className="text-slate-500 font-medium mb-0.5">Version</dt>
          <dd className="m-0 font-medium">v{document.version}</dd>
        </div>
        <div>
          <dt className="text-slate-500 font-medium mb-0.5">Remaining approvers</dt>
          <dd className="m-0 font-medium">{document.remainingApprovers.join(', ') || 'none'}</dd>
        </div>
        <div>
          <dt className="text-slate-500 font-medium mb-0.5">Dependents</dt>
          <dd className="m-0 font-medium">{document.dependents.map((d) => d.title).join(', ') || 'none'}</dd>
        </div>
      </dl>
      <button
        onClick={onApprovePublish}
        disabled={disabled}
        className="font-semibold text-sm px-4 py-2.5 rounded-md bg-indigo-600 text-white transition-colors hover:bg-indigo-700 disabled:bg-slate-100 disabled:text-slate-500 cursor-pointer disabled:cursor-default"
      >
        {document.status === 'published'
          ? 'Published'
          : hasActiveOperation
            ? 'Operation in progress…'
            : 'Approve and Publish'}
      </button>
    </div>
  )
}
