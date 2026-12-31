import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from '../api/send.ts'

test('only Slack, Google Apps Script and Salesforce can be reached', () => {
  const data = { name: 'Ada Obi', amount: '5' }
  const url = (kind: string, target: string) => { const b = build({ kind, target, data, text: 'hi' }); return typeof b === 'string' ? null : new URL(b.url).host }
  assert.equal(url('slack', 'https://hooks.slack.com/services/T0/B0/x'), 'hooks.slack.com')
  assert.equal(url('sheets', 'https://script.google.com/macros/s/AKf_-x/exec'), 'script.google.com')
  assert.equal(url('salesforce', '00D000000000001'), 'webto.salesforce.com')
  for (const bad of ['https://hooks.slack.com.evil.com/services/x', 'http://hooks.slack.com/services/x', 'https://hooks.slack.com/services/x?u=@evil', 'http://169.254.169.254/', 'https://hooks.slack.com/services/../../api']) assert.equal(url('slack', bad), null, bad)
  assert.equal(url('http', 'https://example.com'), null)
  assert.equal(typeof build({ kind: 'slack', target: 'https://hooks.slack.com/services/x', data: { a: { b: 1 } } }), 'string')
  const lead = build({ kind: 'salesforce', target: '00D000000000001', data }) as { init: { body: URLSearchParams } }
  assert.deepEqual([lead.init.body.get('first_name'), lead.init.body.get('last_name')], ['Ada', 'Obi'])
})
