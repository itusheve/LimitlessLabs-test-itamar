type Props = {
  onSimulateEdit: () => void
  onSimulateDelete: () => void
  onForceNextConflict: () => void
}

const buttonClass =
  'text-[13px] font-medium px-3.5 py-1.5 rounded-md border border-slate-200 text-slate-500 bg-transparent transition-colors hover:text-slate-900 hover:border-slate-400 cursor-pointer'

export function DevPanel({ onSimulateEdit, onSimulateDelete, onForceNextConflict }: Props) {
  return (
    <div className="mt-4 px-4 py-3.5 border border-dashed border-slate-300 rounded-xl">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
        Dev panel — simulate server-side changes
      </div>
      <div className="flex gap-2 flex-wrap">
        <button className={buttonClass} onClick={onSimulateEdit}>
          Simulate edit
        </button>
        <button className={buttonClass} onClick={onSimulateDelete}>
          Simulate delete
        </button>
        <button className={buttonClass} onClick={onForceNextConflict}>
          Force next conflict
        </button>
      </div>
    </div>
  )
}
