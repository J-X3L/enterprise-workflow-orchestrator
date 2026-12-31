import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useReactFlow, ReactFlowProvider } from '@xyflow/react'
import { CircleCheck, Download, Plus, Sparkles, Trash2, TriangleAlert, WandSparkles } from 'lucide-react'
import { Canvas, linkId } from './canvas'
import { may } from './engine'
import { SendForm } from './pages'
import { removeWorkflow, saveWorkflow, teamsOf, useMe, useStore } from './store'
import { ICONS, Page } from './ui'
import { arrange, BLOCKS, check, fieldsOf, HEIGHT, newId, OPS, readRules, toFile, WIDTH, type Block, type BlockType, type Config, type Op, type Port, type Problem, type Workflow } from './workflow'

export function Builder() {
  const { id } = useParams()
  const { workflows } = useStore()
  const saved = workflows.find((w) => w.id === id)
  if (!saved) return <Page title="That workflow is gone"><p className="text-lg">It may have been deleted in another window.</p></Page>
  return <ReactFlowProvider key={id}><Editor saved={saved} /></ReactFlowProvider>
}

// shortcut: two people editing one workflow at once overwrite each other, the last change wins. Merge edits when teams share a server.
function Editor({ saved }: { saved: Workflow }) {
  const me = useMe()
  const { people } = useStore()
  const flow = useReactFlow()
  const go = useNavigate()
  const canEdit = may(me, 'build')
  const [w, setW] = useState(saved)
  const [rules, setRules] = useState(saved.rules)
  const [unread, setUnread] = useState<string[]>([])
  const [picked, setPicked] = useState<string | null>(null)
  const [trying, setTrying] = useState(false)
  const latest = useRef(w)
  const teams = teamsOf(people)
  const problems = useMemo(() => check(w, teams), [w, teams.join()])
  const stops = problems.filter((p) => p.stops).length
  const block = w.blocks.find((b) => b.id === picked)
  useEffect(() => { document.title = `${w.name} | Orchestrator` }, [w.name])

  /** A live workflow that breaks goes back to draft, so nobody can send a request into it. */
  const update = (patch: Partial<Workflow>, said?: string) => {
    const next = { ...latest.current, ...patch }
    if (next.live && check(next, teams).some((p) => p.stops)) next.live = false
    latest.current = next
    setW(next)
    saveWorkflow(next, me.name, said)
  }
  const setBlock = (blockId: string, config: Config) => update({ blocks: latest.current.blocks.map((b) => (b.id === blockId ? { ...b, config: { ...b.config, ...config } } : b)) })
  const drop = (ids: string[]) => {
    update({ blocks: latest.current.blocks.filter((b) => !ids.includes(b.id)), links: latest.current.links.filter((l) => !ids.includes(l.from) && !ids.includes(l.to)) })
    setPicked(null)
  }
  const join = (from: string, port: Port, to: string | null) =>
    update({ links: [...latest.current.links.filter((l) => l.from !== from || l.port !== port), ...(to ? [{ from, port, to }] : [])] })

  const add = (type: BlockType, spot?: { x: number; y: number }) => {
    const b: Block = { id: newId(), type, ...(spot ?? { x: 0, y: 0 }), config: type === 'condition' ? { op: 'over', field: fieldsOf(latest.current)[0]?.name } : type === 'form' ? { fields: [{ name: 'name', kind: 'text' }] } : {} }
    const { blocks, links } = latest.current
    // Clicked rather than dragged: follow the picked block, or the last one, when it has a free way out.
    const after = spot ? undefined : (block ?? blocks.at(-1))
    if (after) Object.assign(b, { x: after.x, y: after.y + HEIGHT + 52 })
    while (blocks.some((o) => Math.abs(o.x - b.x) < WIDTH && Math.abs(o.y - b.y) < HEIGHT)) b.x += WIDTH + 40
    const port = after && type !== 'form' ? BLOCKS[after.type].ports.find((p) => !links.some((l) => l.from === after.id && l.port === p)) : undefined
    update({ blocks: [...blocks, b], links: port ? [...links, { from: after!.id, port, to: b.id }] : links })
    setPicked(b.id)
    if (!spot) setTimeout(() => flow.fitView({ padding: '7%', maxZoom: 1, duration: 300 }), 50)
  }
  const onDrop = (e: DragEvent) => {
    const type = e.dataTransfer.getData('block') as BlockType
    if (!Object.hasOwn(BLOCKS, type)) return
    e.preventDefault()
    const at = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    add(type, { x: at.x - WIDTH / 2, y: at.y - HEIGHT / 2 })
  }
  const build = () => {
    const made = readRules(rules)
    setUnread(made.unread)
    if (!made.blocks.length) return
    setPicked(null)
    update({ rules, blocks: made.blocks, links: made.links }, `rebuilt ${w.name} from its rules`)
    setTimeout(() => flow.fitView({ padding: '7%', maxZoom: 1, duration: 400 }), 50)
  }
  const fix = (p: Problem) => {
    const form = latest.current.blocks.find((b) => b.type === 'form')
    if (form && p.addField) setBlock(form.id, { fields: [...(form.config.fields ?? []), { name: p.addField, kind: /amount|cost|price|total|value|days|number/.test(p.addField) ? 'number' : 'text' }] })
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([toFile(w)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: `${w.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="flex min-h-full flex-col p-3 md:p-5 lg:h-dvh">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input aria-label="Workflow name" value={w.name} disabled={!canEdit} maxLength={80} onChange={(e) => update({ name: e.target.value })} className="title min-w-0 flex-1 basis-60 rounded-xl bg-transparent px-2 py-1 text-2xl hover:bg-white focus:bg-white md:text-3xl" />
        <button type="button" onClick={download} className="btn btn-soft"><Download size={17} aria-hidden /> Export JSON</button>
        {canEdit && <button type="button" aria-label="Delete workflow" onClick={() => { if (confirm(`Delete ${w.name}? Requests already sent keep going.`)) { removeWorkflow(w, me.name); go('/workflows') } }} className="btn btn-soft px-3!"><Trash2 size={17} aria-hidden /></button>}
        {canEdit && <button type="button" disabled={!w.live && stops > 0} onClick={() => update({ live: !w.live }, w.live ? `took ${w.name} offline` : `put ${w.name} live`)} className="btn btn-soft">{w.live ? 'Take offline' : 'Put live'}</button>}
        <button type="button" disabled={!w.live || !may(me, 'request')} title={w.live ? undefined : 'Put it live first'} onClick={() => setTrying(true)} className="btn btn-sun">Send a request</button>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[17rem_1fr_17rem]">
        <section aria-label="Rules" className="card flex flex-col gap-3 overflow-y-auto p-4">
          <label htmlFor="rules" className="text-lg font-bold">Write the rules</label>
          <textarea id="rules" value={rules} disabled={!canEdit} onChange={(e) => setRules(e.target.value)} spellCheck={false} maxLength={6000} className="field min-h-64 flex-1 resize-y leading-relaxed lg:min-h-40" placeholder={'When someone submits an expense with name and amount.\nIf the amount is over 500, ask the manager to approve.'} />
          {canEdit && <button type="button" onClick={build} className="btn"><WandSparkles size={17} aria-hidden /> Turn into blocks</button>}
          {unread.length > 0 && (
            <div role="alert" className="rounded-xl bg-bad/8 p-3 text-bad">
              <p className="font-semibold">I couldn’t read {unread.length === 1 ? 'this line' : 'these lines'}, so {unread.length === 1 ? 'it is' : 'they are'} not in the blocks:</p>
              <ul className="mt-1 list-disc pl-5">{unread.map((u) => <li key={u}>{u}</li>)}</ul>
            </div>
          )}
        </section>

        <div className="flex min-h-[30rem] flex-col gap-3">
          {canEdit && (
            <div role="group" aria-label="Add a block" className="flex flex-wrap gap-2">
              {(Object.keys(BLOCKS) as BlockType[]).filter((t) => t !== 'form' || !w.blocks.some((b) => b.type === 'form')).map((t) => {
                const Icon = ICONS[t]
                return <button key={t} type="button" draggable onDragStart={(e) => { e.dataTransfer.setData('block', t); e.dataTransfer.effectAllowed = 'copy' }} onClick={() => add(t)} title={`${BLOCKS[t].about}. Drag it on, or click to add it after the selected block.`} className="flex min-h-11 cursor-grab items-center gap-2 rounded-xl bg-white px-3 font-semibold hover:bg-sun"><Icon size={16} aria-hidden /> {BLOCKS[t].name}</button>
              })}
            </div>
          )}
          <div className="relative min-h-0 flex-1 rounded-3xl bg-night" onDragOver={(e) => e.preventDefault()} onDrop={canEdit ? onDrop : undefined}>
            <Canvas blocks={w.blocks} links={w.links} selected={picked} bad={new Set(problems.flatMap((p) => (p.stops && p.block ? [p.block] : [])))}
              edit={canEdit ? {
                onPick: setPicked,
                onNodes: (changes) => {
                  const gone = changes.flatMap((c) => (c.type === 'remove' ? [c.id] : []))
                  if (gone.length) return drop(gone)
                  const moved = new Map(changes.flatMap((c) => (c.type === 'position' && c.position ? [[c.id, c.position] as const] : [])))
                  if (moved.size) update({ blocks: latest.current.blocks.map((b) => (moved.has(b.id) ? { ...b, ...moved.get(b.id)! } : b)) })
                },
                onEdges: (changes) => {
                  const gone = changes.flatMap((c) => (c.type === 'remove' ? [c.id] : []))
                  if (gone.length) update({ links: latest.current.links.filter((l) => !gone.includes(linkId(l))) })
                },
                onConnect: (c) => join(c.source, c.sourceHandle as Port, c.target),
              } : undefined} />
            {!w.blocks.length && <p className="pointer-events-none absolute inset-0 grid place-items-center p-8 text-center text-lg text-white">Write rules on the left, or drag a block here.</p>}
          </div>
        </div>

        <section aria-label={block ? 'Block settings' : 'Check'} className="card overflow-y-auto p-4">
          {block ? <Settings key={block.id} block={block} w={w} teams={teams} canEdit={canEdit} set={(c) => setBlock(block.id, c)} join={join} drop={() => drop([block.id])} done={() => setPicked(null)} /> : (
            <>
              <h2 className="text-lg font-bold">{stops ? `${stops} to fix before it can go live` : problems.length ? 'Ready, with gaps to look at' : 'No gaps found'}</h2>
              {!problems.length && <p className="mt-3 flex gap-2 text-good"><CircleCheck size={20} aria-hidden className="shrink-0" /> Every path ends somewhere, and every approval has a person.</p>}
              <ul className="mt-3 space-y-2">
                {problems.map((p) => (
                  <li key={p.text + p.block} className={`rounded-xl p-3 ${p.stops ? 'bg-sun/35' : 'bg-ink/6'}`}>
                    <p className="flex gap-2"><TriangleAlert size={18} aria-hidden className="mt-0.5 shrink-0" /><span>{p.text}</span></p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-6 font-semibold whitespace-nowrap underline underline-offset-4">
                      {p.block && <button type="button" onClick={() => setPicked(p.block!)}>Show me</button>}
                      {p.addField && canEdit && <button type="button" onClick={() => fix(p)}>Add it to the form</button>}
                    </div>
                  </li>
                ))}
              </ul>
              {canEdit && w.blocks.length > 0 && <button type="button" onClick={() => { update(arrange(latest.current.blocks, latest.current.links)); setTimeout(() => flow.fitView({ padding: '7%', maxZoom: 1, duration: 300 }), 50) }} className="btn btn-soft mt-4 w-full"><Sparkles size={17} aria-hidden /> Tidy the canvas</button>}
              <p className="mt-4 text-ink/75">Select a block to change it. Drag from a yellow dot to join two blocks.</p>
            </>
          )}
        </section>
      </div>
      {trying && <SendForm workflow={w} close={() => setTrying(false)} />}
    </div>
  )
}

const PORT_NAMES: Record<Port, string> = { next: 'Then go to', yes: 'If yes, go to', no: 'If no, go to', approved: 'If approved, go to', refused: 'If refused, go to' }

function Settings({ block, w, teams, canEdit, set, join, drop, done }: { block: Block; w: Workflow; teams: string[]; canEdit: boolean; set: (c: Config) => void; join: (from: string, port: Port, to: string | null) => void; drop: () => void; done: () => void }) {
  const c = block.config
  const fields = fieldsOf(w)
  const { name, ports } = BLOCKS[block.type]
  const names = [...new Set([...fields.map((f) => f.name), ...(c.field ? [c.field] : [])])]
  const input = (key: 'value' | 'channel' | 'sheet' | 'url', label: string, placeholder: string) => (
    <div><label htmlFor={key} className="label">{label}</label><input id={key} value={c[key] ?? ''} onChange={(e) => set({ [key]: e.target.value })} placeholder={placeholder} className="field" /></div>
  )
  return (
    <fieldset disabled={!canEdit} className="space-y-4">
      <div className="flex items-center justify-between"><h2 className="text-lg font-bold">{name}</h2><button type="button" onClick={done} className="font-semibold underline underline-offset-4">Done</button></div>
      {block.rule && <p className="rounded-xl bg-page p-3"><span className="block text-sm font-semibold">From your rule</span>“{block.rule}”</p>}
      {block.type === 'form' && (
        <div className="space-y-2">
          <p className="label">What the form asks for</p>
          {(c.fields ?? []).map((f, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label={`Question ${i + 1}`} value={f.name} onChange={(e) => set({ fields: c.fields!.map((x, j) => (j === i ? { ...x, name: e.target.value.toLowerCase() } : x)) })} className="field min-w-0" />
              <select aria-label={`Kind of answer ${i + 1}`} value={f.kind} onChange={(e) => set({ fields: c.fields!.map((x, j) => (j === i ? { ...x, kind: e.target.value as 'text' } : x)) })} className="field w-auto!"><option value="text">Text</option><option value="number">Number</option></select>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => set({ fields: c.fields!.filter((_, j) => j !== i) })} className="px-1"><Trash2 size={17} aria-hidden /></button>
            </div>
          ))}
          <button type="button" onClick={() => set({ fields: [...(c.fields ?? []), { name: `question ${(c.fields?.length ?? 0) + 1}`, kind: 'text' }] })} className="btn btn-soft w-full"><Plus size={17} aria-hidden /> Add a question</button>
        </div>
      )}
      {block.type === 'condition' && (
        <>
          <div><label htmlFor="what" className="label">Check</label><select id="what" value={c.field ?? ''} onChange={(e) => set({ field: e.target.value })} className="field"><option value="">Choose an answer</option>{names.map((n) => <option key={n}>{n}</option>)}</select></div>
          <div><label htmlFor="op" className="label">Is it true that it</label><select id="op" value={c.op ?? 'is'} onChange={(e) => set({ op: e.target.value as Op })} className="field">{Object.entries(OPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          {input('value', 'This value', '500')}
        </>
      )}
      {block.type === 'approval' && <div><label htmlFor="team" className="label">Team that decides</label><select id="team" value={c.team ?? ''} onChange={(e) => set({ team: e.target.value })} className="field"><option value="">Choose a team</option>{[...new Set([...teams, ...(c.team ? [c.team] : [])])].map((t) => <option key={t}>{t}</option>)}</select></div>}
      {block.type === 'slack' && input('channel', 'Channel', '#finance')}
      {block.type === 'slack' && <div><label htmlFor="text" className="label">Message</label><textarea id="text" rows={3} value={c.text ?? ''} onChange={(e) => set({ text: e.target.value })} placeholder="Leave empty to send every answer" className="field" />{fields.length > 0 && <p className="mt-1 text-sm text-ink/75">Use {fields.map((f) => `{{${f.name}}}`).join(' ')}</p>}</div>}
      {block.type === 'sheets' && input('sheet', 'Sheet name', 'Expenses')}
      {block.type === 'http' && input('url', 'Web address', 'https://api.yourcompany.com/orders')}
      {ports.map((p) => (
        <div key={p}>
          <label htmlFor={p} className="label">{PORT_NAMES[p]}</label>
          <select id={p} value={w.links.find((l) => l.from === block.id && l.port === p)?.to ?? ''} onChange={(e) => join(block.id, p, e.target.value || null)} className="field">
            <option value="">The end</option>
            {w.blocks.filter((b) => b.id !== block.id && b.type !== 'form').map((b) => <option key={b.id} value={b.id}>{BLOCKS[b.type].name}: {b.config.team ?? b.config.channel ?? b.config.sheet ?? b.config.field ?? b.config.url ?? ''}</option>)}
          </select>
        </div>
      ))}
      <button type="button" onClick={drop} className="btn btn-soft w-full text-bad"><Trash2 size={17} aria-hidden /> Delete this block</button>
    </fieldset>
  )
}
