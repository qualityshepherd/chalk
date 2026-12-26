import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeDb, rows } from './helpers/db.js'
import worker from '../src/index.js'
import { browserSignals, sanitizeHitPayload } from '../src/analytics-core.js'

// what a browser sends on a page load and a script often doesn't, riding on
// the hit each site already sends: no extra requests, no extra writes

// chrome opening a page, as the site's worker reads it
const CHROME = {
  fetchMode: 'navigate',
  fetchDest: 'document',
  fetchSite: 'none',
  fetchUser: '?1',
  lang: 'en-US,en;q=0.9',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  encoding: 'gzip, deflate, br, zstd',
  clientHints: '"Chromium";v="131", "Not_A Brand";v="24"',
  platform: '"macOS"',
  upgrade: '1',
  priority: 'u=0, i',
  tlsVersion: 'TLSv1.3',
  tlsGroup: 'X25519MLKEM768',
  tlsCiphers: 'kR5yMx1rbv3VTnSWfMnbJw4E1Ks=',
  tlsExtensions: 'Q8LdVFmmYylu0jCrZOvvG0ZHBzI=',
  tlsHelloLength: '1802',
  rtt: 21.6
}

test('browserSignals: a browser opening a page says so', async () => {
  const signals = await browserSignals(CHROME)
  assert.deepEqual({ ...signals, client: Boolean(signals.client) }, {
    mode: 'navigate',
    dest: 'document',
    site: 'none',
    user: true,
    lang: 'en-US',
    html: true,
    enc: 'br zstd',
    hints: true,
    platform: 'macOS',
    upgrade: true,
    priority: true,
    tls: 'TLSv1.3',
    group: 'X25519MLKEM768',
    client: true,
    rtt: 22
  })
})

test('browserSignals: a bare script says nothing', async () => {
  const signals = await browserSignals({ accept: '*/*', encoding: 'gzip', tlsVersion: 'TLSv1.2' })
  assert.equal(signals.mode, null)
  assert.equal(signals.user, false)
  assert.equal(signals.lang, null)
  assert.equal(signals.html, false)
  assert.equal(signals.enc, null)
  assert.equal(signals.hints, false)
  assert.equal(signals.upgrade, false)
  assert.equal(signals.client, null)
})

// the client id names the software: every copy of one chrome shares it,
// so 181 ips with one id that isn't a browser's are one crawler
test('browserSignals: one tls client is one id, another is another', async () => {
  const chrome = (await browserSignals(CHROME)).client
  assert.equal((await browserSignals({ ...CHROME, rtt: 300, lang: 'zh-CN' })).client, chrome)
  assert.notEqual((await browserSignals({ ...CHROME, tlsExtensions: 'AAAAAAAAAAAAAAAAAAAAAAAAAAA=' })).client, chrome)
  assert.match(chrome, /^[0-9a-f]{12}$/)
})

test('sanitizeHitPayload: signals are kept to known fields and bounded', () => {
  const hit = { domain: 'blogroll.example', path: '/', ip: '203.0.113.9' }
  assert.equal(sanitizeHitPayload({ ...hit, signals: 'nope' }).signals, undefined)
  const { signals } = sanitizeHitPayload({ ...hit, signals: { lang: 'x'.repeat(5000), rtt: 12, junk: 'dropped', fetchMode: 7 } })
  assert.equal(signals.lang.length, 300)
  assert.equal(signals.rtt, 12)
  assert.equal('junk' in signals, false)
  assert.equal('fetchMode' in signals, false)
})

test('hit: a page view keeps its signals', async () => {
  const db = makeDb()
  const env = { DB: db, IP_SALT: 'salt', HIT_SECRET: 's3cret' }
  const body = { domain: 'blogroll.example', path: '/', ip: '203.0.113.9', ua: 'Mozilla/5.0', signals: CHROME }
  const res = await worker.fetch(new Request('https://chalk.example/hit', {
    method: 'POST', headers: { 'x-hit-secret': 's3cret', 'content-type': 'application/json' }, body: JSON.stringify(body)
  }), env, { waitUntil: () => {} })
  assert.equal(res.status, 200)
  const [row] = rows(db, "SELECT json_extract(signals, '$.mode') AS mode, json_extract(signals, '$.group') AS tlsGroup FROM hits")
  assert.deepEqual({ ...row }, { mode: 'navigate', tlsGroup: 'X25519MLKEM768' })
})
