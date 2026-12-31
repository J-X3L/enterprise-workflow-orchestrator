// Passes one message to Slack, a Google Sheet or Salesforce, which browsers may not call directly.
// Only these three hosts are allowed, so this can't be used to reach anything else.
type Body = { kind?: unknown; target?: unknown; data?: unknown; text?: unknown }

export function build(b: Body): { url: string; init: RequestInit } | string {
  if (typeof b.target !== 'string' || b.target.length > 500) return 'The connection has no address.'
  const data = b.data && typeof b.data === 'object' && Object.values(b.data).every((v) => typeof v === 'string') ? (b.data as Record<string, string>) : null
  if (!data) return 'The request has no answers.'
  const json = (url: string, body: object) => ({ url, init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } })
  if (b.kind === 'slack') return /^https:\/\/hooks\.slack\.com\/services\/[\w/]+$/.test(b.target) ? json(b.target, { text: String(b.text ?? '').slice(0, 3000) }) : 'That is not a Slack webhook address.'
  if (b.kind === 'sheets') return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(b.target) ? json(b.target, data) : 'That is not a Google Apps Script address.'
  if (b.kind === 'salesforce') {
    if (!/^00D\w{12}(\w{3})?$/.test(b.target)) return 'That is not a Salesforce organisation ID.'
    const [first, ...rest] = (data.contact ?? data.name ?? 'Unknown').split(' ')
    const lead = new URLSearchParams({ oid: b.target, retURL: 'https://example.com', first_name: rest.length ? first : '', last_name: rest.join(' ') || first, company: data.company ?? 'Not given', email: data.email ?? '', description: Object.entries(data).map(([k, v]) => `${k}: ${v}`).join('\n') })
    return { url: 'https://webto.salesforce.com/servlet/servlet.WebToLead?encoding=UTF-8', init: { method: 'POST', body: lead } }
  }
  return 'Unknown connection.'
}

export async function POST(req: Request) {
  const say = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status })
  const raw = await req.text()
  if (raw.length > 20_000) return say(413, 'The request is too large.')
  let body: Body
  try { body = JSON.parse(raw) } catch { return say(400, 'The request is not JSON.') }
  const out = build(body ?? {})
  if (typeof out === 'string') return say(400, out)
  try {
    const res = await fetch(out.url, { ...out.init, signal: AbortSignal.timeout(8000) })
    return res.ok ? say(200) : say(502, `The other service answered ${res.status}.`)
  } catch {
    return say(502, 'The other service did not answer.')
  }
}
