import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, Check, Plus, RotateCcw, Upload, X } from 'lucide-react'
import { Canvas } from './canvas'
import { may, whyNot, type Request } from './engine'
import { addSamples, connect, createWorkflow, decide, reset, retry, saveWorkflow, send, useMe, useStore, type Connections } from './store'
import { TEMPLATES } from './templates'
import { ago, Badge, Dialog, Page, summary } from './ui'
import { fieldsOf, fromFile, type Workflow } from './workflow'

/** Redraws "2 min ago" as time passes. */
const useClock = () => { const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 10_000); return () => clearInterval(t) }, []) }

export function Overview() {
  useClock()
  const { requests, workflows } = useStore()
  const me = useMe()
  const mine = requests.filter((r) => !whyNot(r, me))
  const count = (s: string) => requests.filter((r) => r.status === s).length
  const done = requests.filter((r) => r.finishedAt)
  const mean = done.length ? done.reduce((n, r) => n + r.finishedAt! - r.startedAt, 0) / done.length / 1000 : null
  return (
    <Page title={mine.length ? `${mine.length} waiting for you` : `Hello, ${me.name.split(' ')[0]}`} action={<Link to="/workflows" className="btn btn-sun">Start from a workflow <ArrowRight size={17} aria-hidden /></Link>}>
      <div className="grid gap-4 md:grid-cols-[1.5fr_1fr]">
        <div className="rounded-3xl bg-ink p-6 text-white md:p-8">
          <p className="font-semibold">Moving right now</p>
          <p className="title mt-2 text-7xl tabular-nums md:text-8xl">{count('running') + count('waiting')}</p>
          <p className="mt-3 text-white/80">{count('waiting')} waiting for a person, {count('running')} running</p>
        </div>
        <dl className="card grid grid-cols-2 content-center gap-6 p-6 md:p-8">
          {[['Finished', count('done')], ['Refused', count('refused')], ['Need a retry', count('failed')], ['Average time', mean === null ? 'None yet' : mean < 90 ? `${Math.round(mean)} s` : `${Math.round(mean / 60)} min`]].map(([k, v]) => <div key={k}><dt className="text-ink/75">{k}</dt><dd className="title mt-1 text-2xl tabular-nums md:text-3xl">{v}</dd></div>)}
        </dl>
      </div>
      {mine.length > 0 && <section className="mt-10"><h2 className="title mb-4 text-2xl">Your decision</h2><div className="space-y-3">{mine.map((r) => <Decision key={r.id} r={r} />)}</div></section>}
      <section className="mt-10">
        <h2 className="title mb-4 text-2xl">Requests</h2>
        {requests.length ? <Requests list={requests} /> : (
          <div className="card p-8">
            <p className="text-lg">No requests yet. Send one from any of your {workflows.length} workflows, or add samples to see the board fill up.</p>
            <button type="button" onClick={addSamples} className="btn mt-5">Add sample requests</button>
          </div>
        )}
      </section>
    </Page>
  )
}

const place = (r: Request) => {
  if (r.status === 'waiting') return `Waiting for ${r.blocks.find((b) => b.id === r.at)?.config.team}`
  return r.log.at(-1)?.text ?? 'Starting'
}
const Requests = ({ list }: { list: Request[] }) => (
  <ul className="card divide-y divide-ink/10 overflow-hidden">
    {list.map((r) => (
      <li key={r.id}>
        <Link to={`/requests/${r.id}`} className="grid gap-x-6 gap-y-1 px-5 py-4 transition hover:bg-ink/4 md:grid-cols-[1.1fr_1.4fr_auto] md:items-center">
          <span className="min-w-0"><span className="font-semibold">{r.name}</span>{r.sample && <span className="ml-2 rounded-md bg-ink/8 px-2 py-0.5 text-sm">Sample</span>}<span className="block truncate text-ink/75">{summary(r)}</span></span>
          <span className="min-w-0 text-ink/75"><span className="line-clamp-1">{place(r)}</span><span className="text-sm">{r.by}, {ago(r.startedAt)}</span></span>
          <Badge status={r.status} />
        </Link>
      </li>
    ))}
  </ul>
)

function Decision({ r }: { r: Request }) {
  const me = useMe()
  const [why, setWhy] = useState('')
  const [error, setError] = useState('')
  const rule = r.blocks.find((b) => b.id === r.at)?.rule
  const say = (yes: boolean) => { try { decide(r.id, me, yes, why) } catch (e) { setError((e as Error).message) } }
  return (
    <article className="card enter p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-lg font-bold"><Link to={`/requests/${r.id}`} className="hover:underline">{r.name} from {r.by}</Link></h3><p className="text-ink/75">{ago(r.startedAt)}</p></div>
        <dl className="flex flex-wrap gap-x-7 gap-y-2">{Object.entries(r.data).map(([k, v]) => <div key={k}><dt className="text-sm text-ink/75 first-letter:uppercase">{k}</dt><dd className="font-semibold">{v || 'Empty'}</dd></div>)}</dl>
      </div>
      {rule && <p className="mt-4 rounded-xl bg-page p-3">You’re asked because of this rule: <strong>“{rule}”</strong></p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <input aria-label="Reason" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} placeholder="Reason, if you want to give one" className="field min-w-0 flex-1 basis-56" />
        <button type="button" onClick={() => say(false)} className="btn btn-soft"><X size={17} aria-hidden /> Refuse</button>
        <button type="button" onClick={() => say(true)} className="btn btn-sun"><Check size={17} aria-hidden /> Approve</button>
      </div>
      {error && <p role="alert" className="mt-3 text-bad">{error}</p>}
    </article>
  )
}

export function RequestPage() {
  useClock()
  const { id } = useParams()
  const { requests } = useStore()
  const me = useMe()
  const r = requests.find((x) => x.id === id)
  if (!r) return <Page title="That request is gone"><Link to="/" className="btn">Back to the overview</Link></Page>
  const no = whyNot(r, me)
  return (
    <Page title={r.name} action={<Badge status={r.status} />}>
      <div className="grid items-start gap-8 lg:grid-cols-[1.1fr_1fr]">
      <div className="h-[26rem] rounded-3xl bg-night lg:sticky lg:top-6 lg:h-[calc(100dvh-3rem)] lg:max-h-[46rem]"><Canvas blocks={r.blocks} links={r.links} at={r.at} done={new Set(r.log.filter((l) => l.tone !== 'wait' && l.block !== r.at).map((l) => l.block!))} /></div>
      <div className="min-w-0 space-y-8">
      {r.status === 'waiting' && <div>{no ? <p className="card p-5">{no} Switch to someone who can with “Viewing as”.</p> : <Decision r={r} />}</div>}
      {r.status === 'failed' && may(me, 'build') && <button type="button" onClick={() => retry(r, me.name)} className="btn"><RotateCcw size={17} aria-hidden /> Try that step again</button>}
        <section><h2 className="title mb-4 text-2xl">The request</h2><dl className="card flex flex-wrap gap-x-10 gap-y-4 p-5"><div><dt className="text-ink/75">Sent by</dt><dd className="font-semibold">{r.by}</dd></div>{Object.entries(r.data).map(([k, v]) => <div key={k}><dt className="text-ink/75 first-letter:uppercase">{k}</dt><dd className="font-semibold wrap-anywhere">{v || 'Empty'}</dd></div>)}</dl></section>
        <section>
          <h2 className="title mb-4 text-2xl">What happened, and why</h2>
          <ol aria-live="polite" className="space-y-3">
            {r.log.map((l, i) => (
              <li key={i} className="card enter flex gap-4 p-4">
                <span aria-hidden className={`mt-2 size-3 shrink-0 rounded-full ${{ ok: 'bg-good', wait: 'bg-sun', bad: 'bg-bad' }[l.tone]}`} />
                <div className="min-w-0"><p className="font-semibold wrap-anywhere">{l.text}</p>{l.rule && <p className="mt-1 text-ink/75">Rule: “{l.rule}”</p>}<p className="mt-1 text-sm text-ink/75">{new Date(l.at).toLocaleTimeString()}</p></div>
              </li>
            ))}
          </ol>
        </section>
      </div>
      </div>
    </Page>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function Workflows() {
  const { workflows, requests } = useStore()
  const me = useMe()
  const go = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const [choosing, setChoosing] = useState(false)
  const [sending, setSending] = useState<Workflow | null>(null)
  const [error, setError] = useState('')
  const canBuild = may(me, 'build')
  const make = (name: string, rules: string) => go(`/workflows/${createWorkflow(name, rules, me.name)}`)
  const bring = async (f: File) => {
    try {
      if (f.size > 1_000_000) throw new Error('That file is too large to be a workflow.')
      const w = fromFile(await f.text())
      saveWorkflow(w, me.name, `imported ${w.name}`)
      go(`/workflows/${w.id}`)
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <Page title="Workflows" action={canBuild && (
      <div className="flex flex-wrap gap-2">
        <input ref={file} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Workflow file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) bring(f) }} />
        <button type="button" onClick={() => file.current!.click()} className="btn btn-soft"><Upload size={17} aria-hidden /> Import JSON</button>
        <button type="button" onClick={() => setChoosing(true)} className="btn btn-sun"><Plus size={18} aria-hidden /> New workflow</button>
      </div>
    )}>
      {error && <p role="alert" className="mb-5 rounded-xl bg-bad/8 p-4 text-bad">{error}</p>}
      {!workflows.length && <p className="card p-8 text-lg">No workflows yet. Make the first one from a template.</p>}
      <ul className="space-y-3">
        {workflows.map((w) => (
          <li key={w.id} className="card flex flex-wrap items-center gap-x-6 gap-y-4 p-5 md:p-6">
            <div className="min-w-0 flex-1 basis-72">
              <h2 className="text-xl font-bold"><Link to={`/workflows/${w.id}`} className="hover:underline">{w.name}</Link></h2>
              <p className="mt-1 text-ink/75">{w.live ? 'Live' : 'Draft'}, {w.blocks.length} blocks, {plural(requests.filter((r) => r.workflow === w.id).length, 'request')}</p>
            </div>
            <Link to={`/workflows/${w.id}`} className="btn btn-soft">{canBuild ? 'Edit' : 'View'}</Link>
            <button type="button" disabled={!w.live || !may(me, 'request')} onClick={() => setSending(w)} className="btn">Send a request</button>
          </li>
        ))}
      </ul>
      {sending && <SendForm workflow={sending} close={() => setSending(null)} />}
      {choosing && (
        <Dialog title="New workflow" close={() => setChoosing(false)}>
          <ul className="space-y-2">
            {[...TEMPLATES, { name: 'New workflow', about: 'Start with an empty page and write your own rules.', rules: '' }].map((t) => (
              <li key={t.name}><button type="button" onClick={() => make(t.name, t.rules)} className="w-full rounded-2xl bg-page p-4 text-left hover:bg-sun/40"><span className="block text-lg font-bold">{t.rules ? t.name : 'Blank'}</span><span>{t.about}</span></button></li>
            ))}
          </ul>
        </Dialog>
      )}
    </Page>
  )
}

export function SendForm({ workflow: w, close }: { workflow: Workflow; close: () => void }) {
  const me = useMe()
  const go = useNavigate()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    go(`/requests/${send(w, me, Object.fromEntries(fieldsOf(w).map((f) => [f.name, String(form.get(f.name) ?? '').trim()])))}`)
  }
  return (
    <Dialog title={w.name} close={close}>
      <form onSubmit={submit} className="space-y-4">
        {fieldsOf(w).map((f) => <div key={f.name}><label htmlFor={`send-${f.name}`} className="label first-letter:uppercase">{f.name}</label><input id={`send-${f.name}`} name={f.name} required defaultValue={f.name === 'name' ? me.name : ''} type={f.kind === 'number' ? 'number' : 'text'} step="any" maxLength={300} className="field" /></div>)}
        <button className="btn btn-sun w-full">Send as {me.name}</button>
      </form>
    </Dialog>
  )
}

const CONNECTORS: { id: keyof Connections; name: string; ask: string; placeholder: string; how: string; ok: RegExp }[] = [
  { id: 'slack', name: 'Slack', ask: 'Webhook address', placeholder: 'https://hooks.slack.com/services/…', how: 'In Slack, create an app, turn on Incoming Webhooks and copy the address. Slack ties each address to one channel.', ok: /^https:\/\/hooks\.slack\.com\/services\/[\w/]+$/ },
  { id: 'sheets', name: 'Google Sheets', ask: 'Apps Script address', placeholder: 'https://script.google.com/macros/s/…/exec', how: 'In your sheet, open Extensions, Apps Script, paste the script from the README and deploy it as a web app.', ok: /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/ },
  { id: 'salesforce', name: 'Salesforce', ask: 'Organisation ID', placeholder: '00D…', how: 'In Setup, search for Company Information and copy the Organization ID. Web-to-Lead must be on.', ok: /^00D\w{12}(\w{3})?$/ },
]
export function ConnectionsPage() {
  const { connections } = useStore()
  const me = useMe()
  const [draft, setDraft] = useState(connections)
  const [saved, setSaved] = useState(false)
  const can = may(me, 'connect')
  const wrong = CONNECTORS.filter((c) => draft[c.id] && !c.ok.test(draft[c.id]))
  return (
    <Page title="Connections">
      <p className="mb-8 max-w-2xl text-lg">A connection with no address runs in practice mode: requests show exactly what would be sent, and nothing leaves this browser.{!can && ' Only an admin can change these.'}</p>
      <form onSubmit={(e) => { e.preventDefault(); connect(draft, me.name); setSaved(true) }}>
        <fieldset disabled={!can} className="space-y-4">
          {CONNECTORS.map((c) => (
            <div key={c.id} className="card grid gap-5 p-5 md:grid-cols-[1fr_1.4fr] md:p-6">
              <div><h2 className="text-xl font-bold">{c.name}</h2><p className={`mt-1 font-semibold ${connections[c.id] ? 'text-good' : ''}`}>{connections[c.id] ? 'Sending for real' : 'Practice mode'}</p></div>
              <div>
                <label htmlFor={c.id} className="label">{c.ask}</label>
                <input id={c.id} value={can ? draft[c.id] : connections[c.id] && 'Hidden'} onChange={(e) => { setSaved(false); setDraft({ ...draft, [c.id]: e.target.value.trim() }) }} placeholder={c.placeholder} autoComplete="off" spellCheck={false} aria-invalid={wrong.includes(c)} aria-describedby={`${c.id}-how`} className="field" />
                <p id={`${c.id}-how`} className={`mt-2 ${wrong.includes(c) ? 'text-bad' : 'text-ink/75'}`}>{wrong.includes(c) ? `That doesn’t look like a ${c.name} ${c.ask.toLowerCase()}.` : c.how}</p>
              </div>
            </div>
          ))}
          {can && <button disabled={wrong.length > 0} className="btn btn-sun">Save connections</button>}
          {saved && <span role="status" className="ml-4 font-semibold text-good">Saved</span>}
        </fieldset>
      </form>
    </Page>
  )
}

export function Activity() {
  const { activity } = useStore()
  return (
    <Page title="Activity" action={<button type="button" onClick={() => { if (confirm('Clear every workflow, request and connection in this browser, and start again?')) reset() }} className="btn btn-soft"><RotateCcw size={17} aria-hidden /> Reset the demo</button>}>
      {!activity.length ? <p className="card p-8 text-lg">Every change and decision will be listed here.</p> : (
        <ol className="card divide-y divide-ink/10">{activity.map((a, i) => <li key={i} className="flex flex-wrap justify-between gap-x-6 px-5 py-4"><span><strong>{a.who}</strong> {a.text}</span><time className="text-ink/75">{new Date(a.at).toLocaleString()}</time></li>)}</ol>
      )}
    </Page>
  )
}
