/** What a workflow is, how plain English becomes one, and what can be wrong with it. No browser code here, so tests can run it. */

export type BlockType = 'form' | 'condition' | 'approval' | 'slack' | 'sheets' | 'salesforce' | 'http'
export type Field = { name: string; kind: 'text' | 'number' }
export type Config = { fields?: Field[]; field?: string; op?: Op; value?: string; team?: string; channel?: string; text?: string; sheet?: string; url?: string }
/** `rule` is the sentence the block came from. It follows the block into every request's history. */
export type Block = { id: string; type: BlockType; x: number; y: number; config: Config; rule?: string }
export type Port = 'next' | 'yes' | 'no' | 'approved' | 'refused'
export type Link = { from: string; port: Port; to: string }
export type Workflow = { id: string; name: string; rules: string; blocks: Block[]; links: Link[]; live: boolean; updatedAt: number }

export const OPS = { over: 'is over', under: 'is under', least: 'is at least', most: 'is at most', is: 'is', not: 'is not', has: 'contains' } as const
export type Op = keyof typeof OPS

export const BLOCKS: Record<BlockType, { name: string; about: string; ports: Port[] }> = {
  form: { name: 'Request form', about: 'Starts the workflow', ports: ['next'] },
  condition: { name: 'Decision', about: 'Splits on an answer', ports: ['yes', 'no'] },
  approval: { name: 'Approval', about: 'Waits for a person', ports: ['approved', 'refused'] },
  slack: { name: 'Slack message', about: 'Posts to a channel', ports: ['next'] },
  sheets: { name: 'Google Sheets row', about: 'Adds the request', ports: ['next'] },
  salesforce: { name: 'Salesforce lead', about: 'Creates a lead', ports: ['next'] },
  http: { name: 'Internal API', about: 'Sends JSON to a web address', ports: ['next'] },
}

export const newId = () => Math.random().toString(36).slice(2, 9)
export const number = (v: unknown) => Number(String(v ?? '').replace(/[^\d.-]/g, '') || NaN)
export const fieldsOf = (w: Pick<Workflow, 'blocks'>) => w.blocks.find((b) => b.type === 'form')?.config.fields ?? []

/** One line that says what a block does. */
export function describe({ type, config: c }: Block): string {
  if (type === 'form') return c.fields?.map((f) => f.name).join(', ') || 'No questions yet'
  if (type === 'condition') return c.field ? `${c.field} ${OPS[c.op ?? 'is']} ${c.value || '…'}` : 'Choose what to check'
  if (type === 'approval') return c.team ? `${c.team} decides` : 'Choose who decides'
  if (type === 'slack') return c.channel || 'Choose a channel'
  if (type === 'sheets') return c.sheet || 'Choose a sheet'
  if (type === 'salesforce') return 'New lead from the request'
  return c.url || 'Add a web address'
}

/** Fills {{field}} from the request. */
export const fill = (text: string, data: Record<string, string>) => text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k: string) => data[k.toLowerCase()] ?? '')

export function holds({ field = '', op = 'is', value = '' }: Config, data: Record<string, string>): boolean {
  const a = data[field] ?? ''
  const same = a.trim().toLowerCase() === value.trim().toLowerCase()
  if (op === 'over') return number(a) > number(value)
  if (op === 'under') return number(a) < number(value)
  if (op === 'least') return number(a) >= number(value)
  if (op === 'most') return number(a) <= number(value)
  if (op === 'has') return a.toLowerCase().includes(value.trim().toLowerCase())
  return op === 'is' ? same : !same
}

// Plain English -------------------------------------------------------------------

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const clean = (s: string) => s.trim().replace(/^["“']|["”']$/g, '').trim()
const NUMERIC = /amount|cost|price|total|budget|days|number|quantity|value|seats|salary/i
const COMPARE: [RegExp, Op][] = [
  [/^(.+?)\s+(?:is\s+)?(?:over|above|more than|greater than|exceeds)\s+(.+)$/i, 'over'],
  [/^(.+?)\s+(?:is\s+)?(?:under|below|less than)\s+(.+)$/i, 'under'],
  [/^(.+?)\s+(?:is\s+)?at least\s+(.+)$/i, 'least'],
  [/^(.+?)\s+(?:is\s+)?at most\s+(.+)$/i, 'most'],
  [/^(.+?)\s+(?:is not|isn['’]t)\s+(.+)$/i, 'not'],
  [/^(.+?)\s+(?:contains|includes|mentions)\s+(.+)$/i, 'has'],
  [/^(.+?)\s+is\s+(.+)$/i, 'is'],
]

type Draft = Pick<Block, 'type' | 'config'>

function readAction(s: string): Draft[] | null {
  s = s.replace(/^(?:(?:and|then|also|please|finally)[, ]+)+/i, '').replace(/[.!]+$/, '')
  const url = /https?:\/\/\S+/.exec(s)
  if (url) return [{ type: 'http', config: { url: url[0].replace(/[,;)]+$/, '') } }]
  if (/salesforce/i.test(s)) return [{ type: 'salesforce', config: {} }]
  const sheet = /^(?:add|log|save|record|write|put)\b.*?\b(?:to|in|on)\s+(?:the\s+|a\s+|our\s+)?(.*?)\s*(?:google\s+)?(?:sheet|spreadsheet)s?$/i.exec(s)
  if (sheet) return [{ type: 'sheets', config: { sheet: capital(clean(sheet[1].replace(/\bgoogle\b/i, '')) || 'Requests') } }]
  const channel = /#[\w-]+/.exec(s)
  if (channel || /\bslack\b/i.test(s)) {
    const said = /(?:\bthat\b|\bsaying\b|:)\s*(.+)$/i.exec(s)
    return [{ type: 'slack', config: { channel: channel?.[0] ?? '#general', ...(said && { text: clean(said[1]) }) } }]
  }
  const who = /^(?:ask|get|it needs|needs)\s+(?:approval from\s+)?(.+?)(?:\s+(?:to approve|to sign off|for approval|approval)\b.*)?$/i.exec(s) ?? /^(.+?)\s+(?:must approve|has to approve|needs to approve|should approve|must sign off|approves)\b.*$/i.exec(s)
  if (who) return who[1].split(/,?\s+and\s+(?:then\s+)?|,\s*/i).map((t) => ({ type: 'approval', config: { team: capital(clean(t.replace(/^(?:the|their|a|an)\s+/i, '').replace(/\s+team$/i, ''))) } }))
  return null
}

/** Turns written rules into blocks. Sentences it can't read are returned, never guessed at. */
export function readRules(text: string): { blocks: Block[]; links: Link[]; unread: string[] } {
  const blocks: Block[] = []
  const links: Link[] = []
  const unread: string[] = []
  type End = { from: string; port: Port }
  /** Where the next sentence joins on. */
  let open: End[] = []
  let refused: End[] = []
  let lastNo: End | null = null
  const add = (d: Draft, rule: string, from: End[]) => {
    const b: Block = { id: newId(), x: 0, y: 0, rule, ...d }
    blocks.push(b)
    links.push(...from.map((e) => ({ ...e, to: b.id })))
    return b
  }
  /** Adds the actions one after another and returns the open end. */
  const chain = (list: Draft[], rule: string, from: End[]): End[] => {
    for (const d of list) {
      const b = add(d, rule, from)
      if (d.type === 'approval') refused.push({ from: b.id, port: 'refused' })
      from = [{ from: b.id, port: d.type === 'approval' ? 'approved' : 'next' }]
    }
    return from
  }

  const sentences = text.replace(/^\s*(?:\d+[.)]|[-*•])\s+/gm, '').split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
  for (const rule of sentences) {
    const s = rule.replace(/[.!]+$/, '')
    const start = /^when(?:ever)?\s+(?:.+?\s+)?(?:submits?|sends?|asks? for|requests?|makes?|adds?)\s+(?:an?\s+|the\s+|new\s+)*(.+?)(?:,?\s+(?:with|giving)\s+(.+))?$/i.exec(s)
    if (start && !blocks.length) {
      const names = (start[2] ?? 'details').split(/,?\s+and\s+|,\s*/i).map((f) => clean(f.replace(/^(?:an?|the|their|its)\s+/i, '')).toLowerCase()).filter(Boolean)
      const b = add({ type: 'form', config: { fields: names.map((name) => ({ name, kind: NUMERIC.test(name) ? 'number' : 'text' })) } }, rule, [])
      open = [{ from: b.id, port: 'next' }]
      continue
    }
    const otherwise = /^(?:otherwise|if not),?\s+(.+)$/i.exec(s)
    if (otherwise && lastNo) {
      const todo = readAction(otherwise[1])
      if (!todo) { unread.push(rule); continue }
      const no: End = lastNo
      open = [...open.filter((e) => e.from !== no.from || e.port !== 'no'), ...chain(todo, rule, [no])]
      lastNo = null
      continue
    }
    const when = /^if\s+(.+?),\s+(.+)$/i.exec(s)
    if (when) {
      const todo = readAction(when[2])
      if (todo && /\b(?:refused?s?|rejects?|rejected|declined?s?|says? no|turned down)\b/i.test(when[1])) {
        const from = refused
        refused = []
        if (from.length) chain(todo, rule, from)
        else unread.push(rule)
        continue
      }
      const test = COMPARE.map(([re, op]) => ({ m: re.exec(when[1]), op })).find((x) => x.m)
      if (!todo || !test) { unread.push(rule); continue }
      const field = clean(test.m![1].replace(/^(?:the|their|its)\s+/i, '')).toLowerCase()
      const value = clean(test.m![2])
      const c = add({ type: 'condition', config: { field, op: test.op, value: /^(?:over|under|least|most)$/.test(test.op) && !Number.isNaN(number(value)) ? String(number(value)) : value } }, rule, open)
      lastNo = { from: c.id, port: 'no' }
      open = [...chain(todo, rule, [{ from: c.id, port: 'yes' }]), lastNo]
      continue
    }
    const todo = readAction(s)
    if (!todo) { unread.push(rule); continue }
    open = chain(todo, rule, open)
    lastNo = null
  }
  return { ...arrange(blocks, links), unread }
}

export const WIDTH = 224
export const HEIGHT = 92

/** Places blocks left to right by how many steps they are from the start. */
export function arrange(blocks: Block[], links: Link[]): { blocks: Block[]; links: Link[] } {
  const column = new Map(blocks.map((b) => [b.id, 0]))
  // As many passes as blocks is enough without a loop, and stops if there is one.
  for (let pass = 0; pass < blocks.length; pass++) for (const l of links) if (column.has(l.from) && column.has(l.to)) column.set(l.to, Math.min(blocks.length, Math.max(column.get(l.to)!, column.get(l.from)! + 1)))
  // The path runs downwards. Approvals sit to the right, and refusals further right, so skipped steps have a clear line.
  const low = new Set(links.filter((l) => l.port === 'refused').map((l) => l.to))
  const used = new Map<string, number>()
  return {
    links,
    blocks: blocks.map((b) => {
      const col = column.get(b.id)!
      const row = low.has(b.id) ? 'low' : 'main'
      const n = used.get(`${col}${row}`) ?? 0
      used.set(`${col}${row}`, n + 1)
      return { ...b, x: (row === 'low' ? 420 : b.type === 'approval' ? 130 : 0) - n * (WIDTH + 40), y: col * (HEIGHT + 52) }
    }),
  }
}

// Checks --------------------------------------------------------------------------

/** `stops` problems keep a workflow from going live. The others are gaps worth a look. */
export type Problem = { text: string; stops: boolean; block?: string; addField?: string }

export function check(w: Pick<Workflow, 'blocks' | 'links'>, teams: string[]): Problem[] {
  const out: Problem[] = []
  const { blocks, links } = w
  const starts = blocks.filter((b) => b.type === 'form')
  if (starts.length !== 1) out.push({ stops: true, text: starts.length ? 'There are two request forms. Keep one.' : 'There is no request form, so nothing can start this workflow.' })
  const fields = fieldsOf(w)
  if (starts.length && !fields.length) out.push({ stops: true, block: starts[0].id, text: 'The request form asks nothing.' })
  const missing = new Set<string>()
  const goes = (id: string, port: Port) => links.filter((l) => l.from === id && l.port === port)

  const reached = new Set<string>()
  const walk = (id: string, path: string[]) => {
    if (path.includes(id)) return void (out.some((p) => p.text.startsWith('The steps go round')) || out.push({ stops: true, block: id, text: 'The steps go round in a circle, so a request would never finish.' }))
    if (reached.has(id)) return
    for (const l of links) if (l.from === id) walk(l.to, [...path, id])
    reached.add(id)
  }
  if (starts[0]) walk(starts[0].id, [])

  for (const b of blocks) {
    const c = b.config
    const named = `“${BLOCKS[b.type].name}: ${describe(b)}”`
    if (starts.length && b.type !== 'form' && !reached.has(b.id)) out.push({ stops: true, block: b.id, text: `Nothing leads to ${named}.` })
    for (const port of BLOCKS[b.type].ports) if (goes(b.id, port).length > 1) out.push({ stops: true, block: b.id, text: `${named} goes to two places from “${port}”. Keep one.` })
    const uses = [...(b.type === 'condition' && c.field ? [c.field] : []), ...[...(c.text ?? '').matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1].toLowerCase())]
    for (const f of uses) if (!missing.has(f) && !fields.some((x) => x.name === f)) {
      missing.add(f)
      out.push({ stops: true, block: b.id, addField: f, text: `A rule uses “${f}”, but the request form never asks for it.` })
    }
    if (b.type === 'condition') {
      if (!c.field || !c.value) out.push({ stops: true, block: b.id, text: 'A decision has nothing to check yet.' })
      else if (['over', 'under', 'least', 'most'].includes(c.op ?? '') && Number.isNaN(number(c.value))) out.push({ stops: true, block: b.id, text: `${named} compares sizes, but “${c.value}” is not a number.` })
      if (!goes(b.id, 'yes').length && !goes(b.id, 'no').length) out.push({ stops: false, block: b.id, text: `${named} leads nowhere, so it changes nothing.` })
    }
    if (b.type === 'approval') {
      if (!c.team) out.push({ stops: true, block: b.id, text: 'An approval has nobody to decide it.' })
      else if (!teams.some((t) => t.toLowerCase() === c.team!.toLowerCase())) out.push({ stops: true, block: b.id, text: `Nobody is in the ${c.team} team, so requests would wait there for ever.` })
      if (!goes(b.id, 'refused').length) out.push({ stops: false, block: b.id, text: `If ${c.team || 'the approver'} refuses, nobody is told.` })
    }
    if (b.type === 'slack' && !c.channel) out.push({ stops: true, block: b.id, text: 'A Slack message has no channel.' })
    if (b.type === 'http' && !/^https:\/\/\S+$/.test(c.url ?? '')) out.push({ stops: true, block: b.id, text: 'The internal API needs an address that starts with https://.' })
  }
  return out.sort((a, b) => Number(b.stops) - Number(a.stops))
}

// Files ---------------------------------------------------------------------------

export const toFile = ({ name, rules, blocks, links }: Workflow) => JSON.stringify({ format: 'workflow-orchestrator/1', name, rules, blocks, links }, null, 2)

/** Reads an exported file. Throws a sentence a person can act on. */
export function fromFile(text: string): Workflow {
  let f: any
  try { f = JSON.parse(text) } catch { throw new Error('That file is not JSON.') }
  const str = (v: unknown): v is string => typeof v === 'string'
  if (f?.format !== 'workflow-orchestrator/1' || !str(f.name) || !Array.isArray(f.blocks) || !Array.isArray(f.links)) throw new Error('That file was not exported from here.')
  const ids = new Set(f.blocks.map((b: any) => b?.id))
  const good = f.blocks.every((b: any) => str(b?.id) && Object.hasOwn(BLOCKS, b.type) && Number.isFinite(b.x) && Number.isFinite(b.y) && b.config && typeof b.config === 'object'
      && Object.entries(b.config).every(([k, v]) => (k === 'fields' ? Array.isArray(v) && v.every((x: any) => str(x?.name) && ['text', 'number'].includes(x.kind)) : str(v))) && (b.rule === undefined || str(b.rule)))
    && ids.size === f.blocks.length && f.links.every((l: any) => ids.has(l?.from) && ids.has(l?.to) && BLOCKS[f.blocks.find((b: any) => b.id === l.from).type as BlockType].ports.includes(l.port))
  if (!good) throw new Error('That file is damaged: some of its blocks can’t be read.')
  return { id: newId(), name: f.name.slice(0, 80), rules: str(f.rules) ? f.rules : '', blocks: f.blocks, links: f.links, live: false, updatedAt: Date.now() }
}
