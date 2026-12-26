import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeDb, rows } from './helpers/db.js'
import worker from '../src/index.js'
import { insertHit, createSession, recordOwnerIp, getOwnerIps } from '../src/db.js'
import { hashIp } from '../src/analytics-core.js'

// your own visits: whatever ip you open chalk from is you for 30 days, and
// your hits come out of the counts, past ones too. nothing is deleted

const DAY = 86400000
const SALT = 'salt'
const ME = '198.51.100.7'
const STRANGER = '203.0.113.9'

test('owner ips: seen in the last 30 days counts, older doesn\'t', async () => {
  const db = makeDb()
  const now = Date.now()
  await recordOwnerIp(db, 'aaaa', now - 31 * DAY)
  await recordOwnerIp(db, 'bbbb', now - 2 * DAY)
  assert.deepEqual([...await getOwnerIps(db, now)], ['bbbb'])
})

test('owner ips: seeing one again moves it forward, one row each', async () => {
  const db = makeDb()
  const now = Date.now()
  await recordOwnerIp(db, 'aaaa', now - 40 * DAY)
  await recordOwnerIp(db, 'aaaa', now)
  assert.deepEqual([...await getOwnerIps(db, now)], ['aaaa'])
  assert.equal(rows(db, 'SELECT * FROM owner_ips').length, 1)
})

const signedIn = async (db) => {
  await createSession(db, 'tok')
  return { Cookie: 'chalk_session=tok' }
}

const analytics = (headers) => new Request('https://chalk.example/api/analytics?domain=blogroll.example&days=1', { headers })

test('analytics: hits from where you open chalk don\'t count, and say so', async () => {
  const db = makeDb()
  const env = { DB: db, IP_SALT: SALT }
  const ts = Date.now() - 60000
  for (const ip of [ME, ME, STRANGER]) {
    await insertHit(db, { domain: 'blogroll.example', ts, path: '/', ip_hash: await hashIp(ip, SALT) })
  }
  const res = await worker.fetch(analytics({ ...await signedIn(db), 'cf-connecting-ip': ME }), env, { waitUntil: () => {} })
  const today = (await res.json()).days[0].data
  assert.equal(today.totalHits, 1)
  assert.equal(today.mine, 2)
  assert.equal(today.uniques, 1)
})

test('analytics: nobody signed in, nobody recorded', async () => {
  const db = makeDb()
  const res = await worker.fetch(analytics({ 'cf-connecting-ip': ME }), { DB: db, IP_SALT: SALT }, { waitUntil: () => {} })
  assert.equal(res.status, 401)
  assert.deepEqual(rows(db, 'SELECT * FROM owner_ips'), [])
})

// the page judges each hit's face, so it needs the hit's signals
test('analytics: a recent hit carries its signals', async () => {
  const db = makeDb()
  const env = { DB: db, IP_SALT: SALT }
  await insertHit(db, { domain: 'blogroll.example', ts: Date.now() - 60000, path: '/', ip_hash: await hashIp(STRANGER, SALT), signals: JSON.stringify({ mode: 'navigate', user: true }) })
  const res = await worker.fetch(analytics({ ...await signedIn(db), 'cf-connecting-ip': ME }), env, { waitUntil: () => {} })
  const [hit] = (await res.json()).days[0].data.recentHits
  assert.deepEqual(hit.signals, { mode: 'navigate', user: true })
})
