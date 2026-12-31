import { useSyncExternalStore } from 'react'
import { contentOf, decide as decideOn, practise, start, step, type Person, type Request, type Send } from './engine'
import { TEMPLATES } from './templates'
import { newId, readRules, type Workflow } from './workflow'

export type Connections = { slack: string; sheets: string; salesforce: string }
export type State = { workflows: Workflow[]; requests: Request[]; people: Person[]; connections: Connections; activity: { at: number; who: string; text: string }[] }

// shortcut: everything lives in this browser, so the demo needs no account. For a real team, move `change` to a server and check roles there.
const KEY = 'orchestrator-1'
const PEOPLE: Person[] = [
  { id: 'ada', name: 'Ada Obi', role: 'editor', team: 'Operations' },
  { id: 'chidi', name: 'Chidi Eze', role: 'approver', team: 'Manager' },
  { id: 'dana', name: 'Dana Cole', role: 'approver', team: 'Finance' },
  { id: 'hana', name: 'Hana Sato', role: 'approver', team: 'HR' },
  { id: 'sam', name: 'Sam Reyes', role: 'approver', team: 'Security' },
  { id: 'vera', name: 'Vera Lind', role: 'viewer', team: 'Audit' },
  { id: 'omar', name: 'Omar Haddad', role: 'admin', team: 'IT' },
]
export const teamsOf = (people: Person[]) => [...new Set(people.filter((p) => p.role === 'approver').map((p) => p.team))]

const make = (name: string, rules: string, live: boolean): Workflow => {
  const { blocks, links } = readRules(rules)
  return { id: newId(), name, rules, blocks, links, live, updatedAt: Date.now() }
}
const fresh = (): State => ({ workflows: TEMPLATES.slice(0, 3).map((t) => make(t.name, t.rules, true)), requests: [], people: PEOPLE, connections: { slack: '', sheets: '', salesforce: '' }, activity: [] })

let raw: string | null = null
let state: State
function read(): State {
  const saved = localStorage.getItem(KEY)
  if (saved === raw && state) return state
  raw = saved
  try {
    state = saved ? JSON.parse(saved) : fresh()
  } catch {
    state = fresh()
  }
  return state
}
const listeners = new Set<() => void>()
/** Reads the newest saved state first, so two open windows never undo each other's changes. */
export function change(fn: (s: State) => State, said?: { who: string; text: string }) {
  const next = fn(read())
  state = said ? { ...next, activity: [{ at: Date.now(), ...said }, ...next.activity].slice(0, 200) } : next
  raw = JSON.stringify(state)
  localStorage.setItem(KEY, raw)
  listeners.forEach((l) => l())
}
// Other windows of this app hear about a change through the browser's storage event.
addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) listeners.forEach((l) => l()) })
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l) }
export const useStore = () => useSyncExternalStore(subscribe, read)

// Who is looking is per window, so two windows can be two people.
const meListeners = new Set<() => void>()
const readMe = () => sessionStorage.getItem('me') ?? 'ada'
export const setMe = (id: string) => { sessionStorage.setItem('me', id); meListeners.forEach((l) => l()) }
export function useMe(): Person {
  const id = useSyncExternalStore((l) => { meListeners.add(l); return () => void meListeners.delete(l) }, readMe)
  const { people } = useStore()
  return people.find((p) => p.id === id) ?? people[0]
}

// Save the first state at once: its ids are random, and a reload must find the same workflows.
if (!localStorage.getItem(KEY)) change((s) => s)

// Changes -------------------------------------------------------------------------

export const saveWorkflow = (w: Workflow, who?: string, text?: string) =>
  change((s) => ({ ...s, workflows: s.workflows.some((x) => x.id === w.id) ? s.workflows.map((x) => (x.id === w.id ? { ...w, updatedAt: Date.now() } : x)) : [{ ...w, updatedAt: Date.now() }, ...s.workflows] }), who && text ? { who, text } : undefined)
export const removeWorkflow = (w: Workflow, who: string) => change((s) => ({ ...s, workflows: s.workflows.filter((x) => x.id !== w.id) }), { who, text: `deleted ${w.name}` })
export const createWorkflow = (name: string, rules: string, who: string) => {
  const w = make(name, rules, false)
  saveWorkflow(w, who, `created ${name}`)
  return w.id
}
export function send(w: Workflow, by: Person, data: Record<string, string>, sample = false) {
  const r = { ...start(w, by, data), ...(sample && { sample }) }
  change((s) => ({ ...s, requests: [r, ...s.requests].slice(0, 200) }), { who: by.name, text: `sent a request to ${w.name}` })
  return r.id
}
const put = (r: Request) => (s: State): State => ({ ...s, requests: s.requests.map((x) => (x.id === r.id ? r : x)) })
export function decide(id: string, p: Person, approve: boolean, why: string) {
  const r = read().requests.find((x) => x.id === id)!
  change(put(decideOn(r, p, approve, why)), { who: p.name, text: `${approve ? 'approved' : 'refused'} ${r.by}’s request in ${r.name}` })
}
export const retry = (r: Request, who: string) => change(put({ ...r, status: 'running' }), { who, text: `retried a request in ${r.name}` })
export const connect = (connections: Connections, who: string) => change((s) => ({ ...s, connections }), { who, text: 'changed the connections' })
export const reset = () => change(fresh)

/** Three requests in different states, sent through the real engine, so a first visit has something to look at. */
export function addSamples() {
  const { workflows, people } = read()
  const [expense, customer, access] = ['Expense approval', 'New customer hand-off', 'Software access'].map((n) => workflows.find((w) => w.name === n))
  const who = (id: string) => people.find((p) => p.id === id)!
  if (expense) {
    send(expense, who('dana'), { name: 'Dana Cole', amount: '180', reason: 'train tickets' }, true)
    send(expense, who('ada'), { name: 'Ada Obi', amount: '7400', reason: 'four laptops' }, true)
  }
  if (customer) send(customer, who('ada'), { company: 'Northwind', contact: 'Lena Fischer', email: 'lena@northwind.example', value: '4200' }, true)
  if (access) send(access, who('ada'), { name: 'Ada Obi', tool: 'Metabase', reason: 'weekly report', data: 'customer orders' }, true)
}

// Carrying out requests -----------------------------------------------------------

const live: Send = async (b, data) => {
  const { connections } = read()
  if (b.type === 'http') {
    const res = await fetch(b.config.url!, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(`it answered ${res.status}.`)
    return `Sent the request to ${b.config.url}`
  }
  const target = connections[b.type as keyof Connections]
  if (!target) return practise(b, data)
  const res = await fetch('/api/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: b.type, target, data: b.type === 'sheets' ? { ...data, _sheet: b.config.sheet ?? '' } : data, text: contentOf(b, { data }) }), signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `the server answered ${res.status}.`)
  return { slack: 'Posted to Slack', sheets: `Added a row to ${b.config.sheet}`, salesforce: 'Sent the lead to Salesforce' }[b.type as keyof Connections]
}

/** One window at a time carries requests out, so nothing is sent twice. When it closes, the next takes over. */
export function startEngine() {
  navigator.locks.request('orchestrator-engine', async () => {
    for (;;) {
      await new Promise((done) => setTimeout(done, 700))
      await Promise.all(read().requests.filter((r) => r.status === 'running').map(async (r) => {
        const next = await step(r, live)
        // Reset or changed elsewhere while this was sending: leave it alone.
        const now = read().requests.find((x) => x.id === r.id)
        if (now?.status === 'running' && now.at === r.at) change(put(next))
      }))
    }
  })
}
