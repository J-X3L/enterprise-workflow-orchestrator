import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decide, practise, start, step, whyNot, type Person, type Request } from './engine.ts'
import { check, fromFile, readRules, toFile, type Workflow } from './workflow.ts'
import { TEMPLATES } from './templates.ts'

const RULES = TEMPLATES[0].rules
const TEAMS = ['Manager', 'Finance']
const ada: Person = { id: 'a', name: 'Ada', role: 'editor', team: 'Sales' }
const chidi: Person = { id: 'c', name: 'Chidi', role: 'approver', team: 'Manager' }
const dana: Person = { id: 'd', name: 'Dana', role: 'approver', team: 'Finance' }
const make = (rules: string): Workflow => ({ id: 'w', name: 'Expenses', rules, live: true, updatedAt: 0, ...readRules(rules) })
async function go(r: Request, send = practise) { while (r.status === 'running') r = await step(r, send); return r }
const at = (r: Request) => r.blocks.find((b) => b.id === r.at)?.config.team

test('written rules become blocks, each with its sentence', () => {
  const { blocks, links, unread } = readRules(RULES)
  assert.deepEqual(unread, [])
  assert.deepEqual(blocks.map((b) => b.type), ['form', 'condition', 'approval', 'condition', 'approval', 'sheets', 'slack', 'slack'])
  assert.deepEqual(blocks[0].config.fields, [{ name: 'name', kind: 'text' }, { name: 'amount', kind: 'number' }, { name: 'reason', kind: 'text' }])
  assert.deepEqual(blocks[1].config, { field: 'amount', op: 'over', value: '500' })
  assert.deepEqual(blocks[3].config, { field: 'amount', op: 'over', value: '5000' })
  assert.equal(links.filter((l) => l.port === 'refused').length, 2)
  assert.ok(blocks.every((b) => b.rule))
})

test('every template is read in full and can go live', () => {
  for (const t of TEMPLATES) {
    const w = readRules(t.rules)
    assert.deepEqual(w.unread, [], t.name)
    assert.deepEqual(check(w, ['Manager', 'Finance', 'HR', 'Security', 'Legal']).filter((p) => p.stops), [], t.name)
  }
})

test('other ways to say it', () => {
  const kinds = (s: string) => readRules(`When someone sends a request with city, cost.\n${s}`).blocks.slice(1).map((b) => [b.type, ...Object.values(b.config)])
  assert.deepEqual(kinds('Finance must approve.'), [['approval', 'Finance']])
  assert.deepEqual(kinds('Ask the manager and finance to approve.'), [['approval', 'Manager'], ['approval', 'Finance']])
  assert.deepEqual(kinds('Send it to https://api.acme.com/v1.'), [['http', 'https://api.acme.com/v1']])
  assert.deepEqual(kinds('If the city is not Lagos, tell #ops on Slack that {{city}} needs help.'), [['condition', 'city', 'not', 'Lagos'], ['slack', '#ops', '{{city}} needs help']])
  assert.deepEqual(kinds('If cost is at least $1,250.50, ask legal.'), [['condition', 'cost', 'least', '1250.5'], ['approval', 'Legal']])
  const other = readRules('When someone sends a request with city.\nIf city is Lagos, ask the manager.\nOtherwise, tell #ops on Slack.\nCreate a lead in Salesforce.')
  assert.equal(other.links.filter((l) => l.to === other.blocks[4].id).length, 2)
  assert.deepEqual(readRules('Make everything better.').unread, ['Make everything better.'])
})

test('requests take the right path', async () => {
  const w = make(RULES)
  const small = await go(start(w, ada, { name: 'Ada', amount: '120', reason: 'Taxi' }))
  assert.equal(small.status, 'done')
  assert.ok(!small.log.some((l) => /Waiting/.test(l.text)))

  let big = await go(start(w, ada, { name: 'Ada', amount: '$7,400', reason: 'Laptops' }))
  assert.equal(at(big), 'Manager')
  assert.throws(() => decide(big, dana, true, ''), /Only the Manager team/)
  big = await go(decide(big, chidi, true, ''))
  assert.equal(at(big), 'Finance')
  const no = await go(decide(big, dana, false, 'Over budget'))
  assert.equal(no.status, 'refused')
  assert.match(no.log.at(-1)!.text, /#expenses/)
  assert.match(no.log.at(-2)!.rule!, /5,000/)
  assert.equal((await go(decide(big, dana, true, ''))).status, 'done')
})

test('nobody decides their own request, and viewers decide nothing', async () => {
  const r = await go(start(make(RULES), chidi, { name: 'Chidi', amount: '900', reason: 'Desk' }))
  assert.match(whyNot(r, chidi)!, /own request/)
  assert.match(whyNot(r, { ...dana, role: 'viewer', team: 'Manager' })!, /Only the Manager/)
  assert.equal(whyNot(r, { ...ada, role: 'admin' }), null)
})

test('a failed action stops the request there, and it can be tried again', async () => {
  const r = await go(start(make(RULES), ada, { name: 'Ada', amount: '1', reason: '' }), async () => { throw new Error('no answer') })
  assert.equal(r.status, 'failed')
  assert.equal((await go({ ...r, status: 'running' })).status, 'done')
})

test('checks find the gaps in the rules', () => {
  const say = (rules: string) => check(readRules(rules), TEAMS).map((p) => p.text).join('\n')
  assert.match(say('When someone sends a request with name.\nIf amount is over 5, ask the manager.'), /uses “amount”, but the request form never asks/)
  assert.match(say('When someone sends a request with name.\nAsk legal to approve.'), /Nobody is in the Legal team/)
  assert.match(say('When someone sends a request with name.\nAsk the manager.'), /If Manager refuses, nobody is told/)
  assert.match(say('Ask the manager.'), /no request form/)
  const w = readRules(RULES)
  assert.match(check({ ...w, links: [...w.links.filter((l) => l.from !== w.blocks[6].id), { from: w.blocks[6].id, port: 'next', to: w.blocks[1].id }] }, TEAMS).map((p) => p.text).join(), /round in a circle/)
  assert.match(check({ ...w, links: w.links.slice(1) }, TEAMS).map((p) => p.text).join(), /Nothing leads to/)
})

test('export and import keep the workflow, and refuse damaged files', () => {
  const w = make(RULES)
  const back = fromFile(toFile(w))
  assert.deepEqual([back.name, back.blocks, back.links, back.live], [w.name, w.blocks, w.links, false])
  assert.throws(() => fromFile('nope'), /not JSON/)
  assert.throws(() => fromFile('{}'), /not exported from here/)
  assert.throws(() => fromFile(toFile({ ...w, links: [{ from: 'x', port: 'next', to: 'y' }] })), /damaged/)
  assert.throws(() => fromFile(toFile({ ...w, blocks: [{ ...w.blocks[0], type: 'constructor' as never }], links: [] })), /damaged/)
})
