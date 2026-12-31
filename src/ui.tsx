import { useEffect, useRef, type ReactNode } from 'react'
import { ClipboardList, Cloud, Hash, Split, Stamp, Table2, Webhook, X } from 'lucide-react'
import type { Request, Status } from './engine'
import type { BlockType } from './workflow'

export const ICONS: Record<BlockType, typeof Hash> = { form: ClipboardList, condition: Split, approval: Stamp, slack: Hash, sheets: Table2, salesforce: Cloud, http: Webhook }

const STATUS: Record<Status, [string, string]> = {
  running: ['Running', 'bg-ink/10'], waiting: ['Waiting', 'bg-sun'], done: ['Finished', 'bg-good/12 text-good'], refused: ['Refused', 'bg-bad/10 text-bad'], failed: ['Failed', 'bg-bad text-white'],
}
export const Badge = ({ status }: { status: Status }) => <span className={`inline-block shrink-0 justify-self-start rounded-full px-3 py-1 text-sm font-semibold ${STATUS[status][1]}`}>{STATUS[status][0]}</span>

export function Page({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  useEffect(() => { document.title = `${title} | Orchestrator` }, [title])
  return (
    <div className="enter mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><h1 className="title text-3xl md:text-5xl">{title}</h1>{action}</div>
      {children}
    </div>
  )
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current!.showModal(), [])
  return (
    <dialog ref={ref} aria-label={title} onClose={close} className="m-auto w-[calc(100%-1.5rem)] max-w-xl rounded-3xl bg-white p-6 text-ink md:p-8">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="title text-2xl">{title}</h2>
        <button type="button" aria-label="Close" onClick={() => ref.current!.close()} className="grid size-11 shrink-0 place-items-center rounded-xl bg-ink/8 hover:bg-ink/15"><X size={19} aria-hidden /></button>
      </div>
      {children}
    </dialog>
  )
}

export const ago = (t: number, now = Date.now()) => {
  const s = Math.max(0, Math.round((now - t) / 1000))
  return s < 10 ? 'just now' : s < 60 ? `${s} seconds ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(t).toLocaleDateString()
}
export const summary = (r: Request) => Object.values(r.data).filter(Boolean).slice(0, 3).join(', ')
