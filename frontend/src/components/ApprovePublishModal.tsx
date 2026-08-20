import type { ApprovePublishModalState } from '../features/document/controller'

type Props = {
  modal: ApprovePublishModalState
  onConfirm: () => void
  onClose: () => void
}

const primaryBtn =
  'font-semibold text-sm px-4 py-2 rounded-md bg-indigo-600 text-white transition-colors hover:bg-indigo-700 cursor-pointer'
const secondaryBtn =
  'font-semibold text-sm px-4 py-2 rounded-md bg-white border border-slate-200 text-slate-700 transition-colors hover:border-slate-400 cursor-pointer'

export function ApprovePublishModal({ modal, onConfirm, onClose }: Props) {
  if (modal.phase === 'closed') return null

  return (
    <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-5 z-50">
      <div className="bg-white rounded-2xl p-7 w-full max-w-md shadow-2xl">
        <h3 className="text-lg font-bold m-0 mb-4">Approve and Publish</h3>

        {modal.phase === 'loading' && <p className="text-slate-500 text-sm">Fetching publish context…</p>}

        {modal.phase === 'confirming' && <p className="text-slate-500 text-sm">Submitting approval…</p>}

        {modal.phase === 'error' && (
          <>
            <p className="text-red-600 text-sm mb-5">{modal.message}</p>
            <div className="flex gap-2 justify-end">
              <button className={secondaryBtn} onClick={onClose}>
                Close
              </button>
            </div>
          </>
        )}

        {modal.phase === 'open' && (
          <>
            {modal.conflict && (
              <p className="bg-amber-50 text-amber-800 px-3.5 py-2.5 rounded-md text-[13px] leading-relaxed mb-4">
                The document changed since you were shown this context (was v{modal.conflict.versionSeen}, now
                v{modal.conflict.currentVersion}). Review the refreshed details below and confirm again.
              </p>
            )}
            <dl className="text-sm mb-6 flex flex-col gap-2 text-slate-700">
              <div>Publishing version: v{modal.context.version}</div>
              <div>
                Dependent documents that will be updated:{' '}
                {modal.context.dependents.map((d) => d.title).join(', ') || 'none'}
              </div>
              <div>Subscribers who will be notified: {modal.context.subscribers.join(', ') || 'none'}</div>
              <div>Remaining approvers: {modal.context.remainingApprovers.join(', ') || 'none'}</div>
            </dl>
            <div className="flex gap-2 justify-end">
              <button className={secondaryBtn} onClick={onClose}>
                Cancel
              </button>
              <button className={primaryBtn} onClick={onConfirm}>
                Confirm
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
