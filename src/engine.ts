/** Moves a request through its workflow, one block at a time. */
import { BLOCKS, describe, fill, holds, newId, OPS, type Block, type Link, type Port, type Workflow } from './workflow.ts'

export type Role = 'admin' | 'editor' | 'approver' | 'viewer'
export type Person = { id: string; name: string; role: Role; team: string }
export const ROLES: Record<Role, { name: string; about: string }> = {
  admin: { name: 'Admin', about: 'Everything, including connections' },
  editor: { name: 'Editor', about: 'Builds workflows and sends requests' },
  approver: { name: 'Approver', about: 'Decides for their team and sends requests' },
  viewer: { name: 'Viewer', about: 'Looks, but changes nothing' },
}
const MAY: Record<string, Role[]> = { build: ['admin', 'editor'], request: ['admin', 'editor', 'approver'], connect: ['admin'] }
export const may = (p: Person, what: 'build' | 'request' | 'connect') => MAY[what].includes(p.role)

export type Entry = { at: number; block?: string; text: string; tone: 'ok' | 'wait' | 'bad'; rule?: string }
export type Status = 'running' | 'waiting' | 'done' | 'refused' | 'failed'
export type Request = {
  id: string; workflow: string; name: string; by: string; byId: string; data: Record<string, string>
  /** The workflow as it was when the request was sent, so later edits never change a request already under way. */
  blocks: Block[]; links: Link[]
  at: string | null; status: Status; refused: boolean; startedAt: number; finishedAt?: number; log: Entry[]; steps: number; sample?: boolean
}
/** Carries out an action and says what happened. Throws when it did not work. */
export type Send = (block: Block, data: Record<string, string>) => Promise<string>

export function start(w: Workflow, by: Person, data: Record<string, string>, now = Date.now()): Request {
  const form = w.blocks.find((b) => b.type === 'form')!
  return { id: newId(), workflow: w.id, name: w.name, by: by.name, byId: by.id, data, blocks: w.blocks, links: w.links, at: form.id, status: 'running', refused: false, startedAt: now, log: [], steps: 0 }
}

function leave(r: Request, port: Port, entry: Entry): Request {
  const next = r.links.find((l) => l.from === r.at && l.port === port)?.to ?? null
  const refused = r.refused || port === 'refused'
  const log = [...r.log, entry]
  if (next) return { ...r, at: next, status: 'running', refused, log, steps: r.steps + 1 }
  return { ...r, at: null, status: refused ? 'refused' : 'done', refused, log, steps: r.steps + 1, finishedAt: entry.at }
}

export async function step(r: Request, send: Send, clock = Date.now): Promise<Request> {
  const b = r.blocks.find((x) => x.id === r.at)
  if (r.status !== 'running' || !b) return r
  const note = (text: string, tone: Entry['tone'] = 'ok'): Entry => ({ at: clock(), block: b.id, text, tone, rule: b.rule })
  const fail = (text: string): Request => ({ ...r, status: 'failed', log: [...r.log, note(text, 'bad')] })
  if (r.steps > 200) return fail('Stopped after 200 steps. The workflow goes round in a circle.')
  if (b.type === 'form') return leave(r, 'next', note(`${r.by} sent the request`))
  if (b.type === 'condition') {
    const yes = holds(b.config, r.data)
    const { field = '', op = 'is', value } = b.config
    return leave(r, yes ? 'yes' : 'no', note(`Is ${field} ${OPS[op].replace(/^is ?/, '')} ${value}? It is ${r.data[field] || 'empty'}, so ${yes ? 'yes' : 'no'}`.replace(/\s+/g, ' ')))
  }
  if (b.type === 'approval') return { ...r, status: 'waiting', log: [...r.log, note(`Waiting for ${b.config.team}`, 'wait')] }
  try {
    return leave(r, 'next', note(await send(b, r.data)))
  } catch (e) {
    return fail(`${BLOCKS[b.type].name} did not work: ${(e as Error).message}`)
  }
}

/** Null when this person may decide, or the reason they may not. */
export function whyNot(r: Request, p: Person): string | null {
  const b = r.blocks.find((x) => x.id === r.at)
  if (r.status !== 'waiting' || !b) return 'This request is not waiting for a decision.'
  if (r.byId === p.id) return 'You can’t decide your own request.'
  if (p.role === 'admin') return null
  if (p.role !== 'approver' || p.team.toLowerCase() !== b.config.team?.toLowerCase()) return `Only the ${b.config.team} team can decide this.`
  return null
}

export function decide(r: Request, p: Person, approve: boolean, why: string, now = Date.now()): Request {
  const no = whyNot(r, p)
  if (no) throw new Error(no)
  const b = r.blocks.find((x) => x.id === r.at)!
  return leave(r, approve ? 'approved' : 'refused', { at: now, block: b.id, rule: b.rule, tone: approve ? 'ok' : 'bad', text: `${p.name} ${approve ? 'approved' : 'refused'} it${why.trim() ? `: “${why.trim()}”` : ''}` })
}

/** What a block sends out: the message, or the request's answers. */
export const contentOf = (b: Block, r: { data: Record<string, string>; name?: string }) => {
  const all = Object.entries(r.data).map(([k, v]) => `${k}: ${v}`).join(', ')
  return b.config.text ? fill(b.config.text, r.data) : all
}

/** Practice mode: says exactly what would be sent, and sends nothing. */
export const practise: Send = async (b, data) => {
  const what = contentOf(b, { data })
  if (b.type === 'slack') return `Practice: would post to ${b.config.channel} on Slack, “${what}”`
  if (b.type === 'sheets') return `Practice: would add a row to ${b.config.sheet}, ${what}`
  if (b.type === 'salesforce') return `Practice: would create a Salesforce lead, ${what}`
  return `Practice: would send the request to ${describe(b)}`
}
