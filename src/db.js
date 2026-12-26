import { isSessionExpired, isNonceExpired, hashToken, SESSION_TTL_MS } from './auth.js'

export async function insertHit (db, hit) {
  await db.prepare(
    'INSERT INTO hits (domain, ts, path, country, city, region, device, referrer, ip_hash, asn, rss_feed, rss_subs, rss_client, as_organization, http_protocol, status, signals) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(
    hit.domain, hit.ts, hit.path, hit.country || null, hit.city || null,
    hit.region || null, hit.device || null, hit.referrer || null,
    hit.ip_hash || null, hit.asn || null,
    hit.rss_feed || null, hit.rss_subs || null, hit.rss_client || null,
    hit.as_organization || null, hit.http_protocol || null, hit.status ?? null, hit.signals || null
  ).run()
  // Keeps the domain nav's source cheap - getDomains() reads this instead of
  // scanning the full (unboundedly growing) hits table on every dashboard load.
  await db.prepare('INSERT OR IGNORE INTO domains (domain) VALUES (?)').bind(hit.domain).run()
}

// where you open chalk from is you for this long
export const OWNER_IP_DAYS = 30

export async function recordOwnerIp (db, ipHash, now) {
  await db.prepare(
    'INSERT INTO owner_ips (ip_hash, last_seen) VALUES (?,?) ON CONFLICT(ip_hash) DO UPDATE SET last_seen=excluded.last_seen'
  ).bind(ipHash, now).run()
}

export async function getOwnerIps (db, now) {
  const { results } = await db.prepare('SELECT ip_hash FROM owner_ips WHERE last_seen >= ?')
    .bind(now - OWNER_IP_DAYS * 86400000).all()
  return new Set(results.map(r => r.ip_hash))
}

export async function incrementBotCount (db, domain, date) {
  await db.prepare(
    'INSERT INTO bot_counts (domain, date, count) VALUES (?,?,1) ON CONFLICT(domain,date) DO UPDATE SET count=count+1'
  ).bind(domain, date).run()
}

// If a query ever returns exactly this many rows, there may be more within
// the requested window that got cut off - callers should treat that as a
// signal to warn, not silently aggregate a partial result as if complete.
export const HITS_QUERY_LIMIT = 20000

export async function queryHits (db, domain, since) {
  const { results } = await db.prepare(
    `SELECT ts, path, country, city, region, device, referrer, ip_hash, asn, rss_feed, rss_subs, rss_client, as_organization, http_protocol, status, signals FROM hits WHERE domain=? AND ts>=? ORDER BY ts DESC LIMIT ${HITS_QUERY_LIMIT}`
  ).bind(domain, since).all()
  return results
}

export async function queryBotCounts (db, domain, sinceDate) {
  const { results } = await db.prepare(
    'SELECT date, count FROM bot_counts WHERE domain=? AND date>=? ORDER BY date DESC'
  ).bind(domain, sinceDate).all()
  return results
}

// Temporary: caps distinct unknown UAs remembered per domain, so a flood of
// unique garbage strings can't grow rss_unknown_ua unboundedly while this
// debug collection is running.
const UNKNOWN_RSS_UA_CAP = 300

export async function recordUnknownRssUa (db, domain, path, ua, timestamp) {
  const updated = await db.prepare(
    'UPDATE rss_unknown_ua SET count = count + 1, last_seen = ?, path = ? WHERE domain = ? AND ua = ?'
  ).bind(timestamp, path, domain, ua).run()
  if (updated.meta.changes > 0) return
  const { count } = await db.prepare('SELECT COUNT(*) AS count FROM rss_unknown_ua WHERE domain = ?').bind(domain).first()
  if (count >= UNKNOWN_RSS_UA_CAP) return
  await db.prepare(
    'INSERT OR IGNORE INTO rss_unknown_ua (domain, ua, path, count, first_seen, last_seen) VALUES (?,?,?,1,?,?)'
  ).bind(domain, ua, path, timestamp, timestamp).run()
}

export async function getDomains (db) {
  const { results } = await db.prepare(
    'SELECT domain FROM domains ORDER BY domain'
  ).all()
  return results.map(r => r.domain)
}

// Auth

export async function createNonce (db, nonce) {
  await db.prepare('INSERT INTO nonces (nonce, created_at) VALUES (?,?)').bind(nonce, Date.now()).run()
  await db.prepare('DELETE FROM nonces WHERE created_at < ?').bind(Date.now() - 10 * 60 * 1000).run()
}

export async function consumeNonce (db, nonce) {
  // Atomic: DELETE ... RETURNING means only one concurrent request racing
  // on the same nonce can get the row back - a second request gets null,
  // not the timestamp, so the same challenge can't be consumed twice.
  const row = await db.prepare('DELETE FROM nonces WHERE nonce=? RETURNING created_at').bind(nonce).first()
  if (!row) return false
  return !isNonceExpired(row.created_at, Date.now())
}

export async function createSession (db, token) {
  const hash = await hashToken(token)
  await db.prepare('INSERT INTO sessions (token, created_at) VALUES (?,?)').bind(hash, Date.now()).run()
}

export async function getValidSession (db, token) {
  const hash = await hashToken(token)
  const row = await db.prepare('SELECT created_at FROM sessions WHERE token=?').bind(hash).first()
  if (!row) return null
  if (isSessionExpired(row.created_at, Date.now())) {
    await db.prepare('DELETE FROM sessions WHERE token=?').bind(hash).run().catch(() => {})
    return null
  }
  return row
}

export async function deleteSession (db, token) {
  const hash = await hashToken(token)
  await db.prepare('DELETE FROM sessions WHERE token=?').bind(hash).run()
}

// table is interpolated into SQL below - restrict it to a known set so this
// can't become an injection vector if a future callsite passes it dynamically.
const RATE_LIMIT_TABLES = new Set(['login_attempts', 'challenge_attempts'])

export async function getRateLimit (db, table, ip) {
  if (!RATE_LIMIT_TABLES.has(table)) throw new Error('invalid rate limit table')
  const row = await db.prepare(`SELECT count, reset_at FROM ${table} WHERE ip=?`).bind(ip).first()
  return row ? { count: row.count, resetAt: row.reset_at } : null
}

// Atomic: the count/reset_at transition happens inside the UPSERT itself,
// so two concurrent requests from the same IP can't both read the same
// stale count and each write count+1, silently losing an attempt (which
// is exactly what the old getRateLimit-then-setRateLimit sequence allowed).
export async function incrementRateLimit (db, table, ip, now, windowMs) {
  if (!RATE_LIMIT_TABLES.has(table)) throw new Error('invalid rate limit table')
  const resetAt = now + windowMs
  await db.prepare(
    `INSERT INTO ${table} (ip, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(ip) DO UPDATE SET
       count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
       reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END`
  ).bind(ip, resetAt, now, now, resetAt).run()
}

// D1 bills a delete as a write, plus one per index (hits has two), so each
// hit costs ~3. The free tier is 100k writes a day across the account. The
// first unbounded sweep ate all of it; this drains a backlog over days.
export const PURGE_HITS_PER_RUN = 5000

// Retention sweep, run from the daily cron. Every server log on earth
// rotates; this one never did, so it held every visitor since the table was
// created. Batched so it's one round trip and all-or-nothing.
export async function purgeExpired (db, now, retentionDays, maxHits = PURGE_HITS_PER_RUN) {
  const cutoffTs = now - retentionDays * 86400000
  const cutoffDate = new Date(cutoffTs).toISOString().slice(0, 10)

  const [hits, botCounts, logins, challenges, sessions] = await db.batch([
    db.prepare(
      'DELETE FROM hits WHERE rowid IN (SELECT rowid FROM hits WHERE ts < ? ORDER BY ts LIMIT ?)'
    ).bind(cutoffTs, maxHits),

    // No visitor in these - they're per-day totals. But nothing can render a
    // day whose hits are gone, so they'd sit there forever unreadable.
    db.prepare('DELETE FROM bot_counts WHERE date < ?').bind(cutoffDate),

    // These two key on the raw address, not a hash - the only cleartext IPs
    // in the database. An expired row already counts as no row, since the
    // next attempt's UPSERT resets count to 1 either way, so dropping them
    // changes no behaviour and is the one sweep here with a real reason
    // beyond tidiness.
    db.prepare('DELETE FROM login_attempts WHERE reset_at < ?').bind(now),
    db.prepare('DELETE FROM challenge_attempts WHERE reset_at < ?').bind(now),

    db.prepare('DELETE FROM sessions WHERE created_at < ?').bind(now - SESSION_TTL_MS)
  ])

  return {
    hits: hits?.meta?.changes ?? 0,
    botCounts: botCounts?.meta?.changes ?? 0,
    rateLimits: (logins?.meta?.changes ?? 0) + (challenges?.meta?.changes ?? 0),
    sessions: sessions?.meta?.changes ?? 0
  }
}
