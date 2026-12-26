import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBot, isDatacenter, parseDevice, parseRssSubscribers, sanitizeHitPayload, botSignals, getBotFlaggedIps, hashIp, isScriptedHit, countRssReaders } from '../src/analytics-core.js'

test('isBot: wp-login is a bot', () => {
  assert.equal(isBot('/wp-login.php', 'Mozilla/5.0'), true)
})

test('isBot: .env path is a bot', () => {
  assert.equal(isBot('/.env', 'Mozilla/5.0'), true)
})

test('isBot: normal post path with browser UA is not a bot', () => {
  assert.equal(isBot('/posts/hello', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), false)
})

// blogroll's robot reading a homepage for its tag, then the roll it points at
test('isBot: blogroll reading a homepage and its roll is a bot', () => {
  assert.equal(isBot('/', 'blogroll/0.1 (+https://blogroll.brine.dev)'), true)
  assert.equal(isBot('/blogroll.txt', 'blogroll/0.1'), true)
})

test('isBot: root path is not a bot', () => {
  assert.equal(isBot('/', 'Mozilla/5.0'), false)
})

test('isBot: path with query string is not a bot', () => {
  assert.equal(isBot('/?t=javascript', 'Mozilla/5.0'), false)
})

test('isBot: bot prefix /wp- is a bot', () => {
  assert.equal(isBot('/wp-admin/', 'Mozilla/5.0'), true)
})

test('isBot: empty UA is suspicious but path-driven', () => {
  assert.equal(isBot('/', ''), false)
  assert.equal(isBot('/wp-login.php', ''), true)
})

test('isBot: slackbot UA is a bot', () => {
  assert.equal(isBot('/', 'Slackbot-LinkExpanding 1.0'), true)
})

test('isBot: WordPress rest_route scanner probe is a bot', () => {
  assert.equal(isBot('/?rest_route=/batch/v1', 'Mozilla/5.0'), true)
  assert.equal(isBot('/blog/?rest_route=%2Fbatch%2Fv1', 'Mozilla/5.0'), true)
})

test('isBot: WordPress wp/v2 path anywhere (not just as a prefix) is a bot', () => {
  assert.equal(isBot('/blog/wp/v2/posts/9999999', 'Mozilla/5.0'), true)
})

test('isBot: /ip probe is a bot', () => {
  assert.equal(isBot('/ip', 'Mozilla/5.0'), true)
})

test('isBot: bare /env scanner probe is a bot', () => {
  assert.equal(isBot('/env', 'Mozilla/5.0'), true)
})

test('isBot: nodeinfo discovery probes are a bot', () => {
  assert.equal(isBot('/.well-known/nodeinfo', 'Mozilla/5.0'), true)
  assert.equal(isBot('/nodeinfo/2.1', 'Mozilla/5.0'), true)
})

// favicon/robots.txt/sitemap/manifest.json are universal across every site
// this app forwards hits from - centralized here instead of duplicated in
// each app's own shouldSkip.
test('isBot: favicon requests are a bot', () => {
  assert.equal(isBot('/favicon.ico', 'Mozilla/5.0'), true)
})

test('isBot: robots.txt is a bot', () => {
  assert.equal(isBot('/robots.txt', 'Mozilla/5.0'), true)
})

test('isBot: sitemap requests are a bot', () => {
  assert.equal(isBot('/sitemap.xml', 'Mozilla/5.0'), true)
})

test('isBot: manifest.json is a bot', () => {
  assert.equal(isBot('/manifest.json', 'Mozilla/5.0'), true)
})

test('isDatacenter: known datacenter ASN returns true', () => {
  assert.equal(isDatacenter(14618), true) // AWS
  assert.equal(isDatacenter(15169), true) // Google Cloud
  assert.equal(isDatacenter(136907), true) // Huawei Cloud
})

// their own crawler networks: people on facebook or yandex browser come from their isp
test('isDatacenter: meta and yandex crawler networks are bots', () => {
  assert.equal(isDatacenter(32934), true) // Meta
  assert.equal(isDatacenter(13238), true) // Yandex
})

// seen dec 2026: a scanner asking a page to fetch the cloud's credentials,
// encoded so the plain pattern missed it
test('isBot: an encoded probe is caught like a plain one', () => {
  assert.equal(isBot('/?url=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data%2F', 'Mozilla/5.0'), true)
  assert.equal(isBot('/?url=http%3A%2F%2F169.254.169.254%2Fmetadata%2Finstance%3Fapi-version%3D2021-02-01', 'Mozilla/5.0'), true)
  assert.equal(isBot('/?q=%E0%A4%A', 'Mozilla/5.0'), false)
})

// a boost sends every instance after the link for its preview
test('isBot: fediverse servers fetching a preview are bots', () => {
  assert.equal(isBot('/', 'http.rb/5.1.1 (Mastodon/4.2.10; +https://mastodon.social/)'), true)
  assert.equal(isBot('/', 'Pleroma 2.6.2; https://example.social <admin@example.social>'), true)
  assert.equal(isBot('/', 'Akkoma 3.10.4; https://example.social <admin@example.social>'), true)
  assert.equal(isBot('/', 'Misskey/2024.5.0 (https://example.social)'), true)
})

// google's own crawler networks: ~1,000 hits, every one from a data center city
test('isDatacenter: google crawler networks are bots', () => {
  assert.equal(isDatacenter(43515), true)
  assert.equal(isDatacenter(19527), true)
})

// seen dec 2026 on brine.dev: same posts, same minute, from beijing, singapore and santa clara
test('isDatacenter: the cloud networks behind a synced crawl are bots', () => {
  assert.equal(isDatacenter(132203), true)
  assert.equal(isDatacenter(55990), true)
  assert.equal(isDatacenter(150436), true)
  assert.equal(isDatacenter(4811), true)
})

test('isDatacenter: unknown ASN returns false', () => {
  assert.equal(isDatacenter(12345), false)
})

test('isDatacenter: null/undefined ASN is falsy', () => {
  assert.ok(!isDatacenter(null))
  assert.ok(!isDatacenter(undefined))
})

test('isDatacenter: string ASN is coerced', () => {
  assert.equal(isDatacenter('14618'), true)
})

test('parseDevice: mobile UA returns mobile', () => {
  assert.equal(parseDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'mobile')
})

test('parseDevice: Android UA returns mobile', () => {
  assert.equal(parseDevice('Mozilla/5.0 (Linux; Android 13; Pixel 7)'), 'mobile')
})

test('parseDevice: desktop UA returns desktop', () => {
  assert.equal(parseDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'), 'desktop')
})

test('parseDevice: empty UA returns desktop', () => {
  assert.equal(parseDevice(''), 'desktop')
})

test('parseRssSubscribers: Feedly subscriber count', () => {
  const result = parseRssSubscribers('Feedly/1.0 (42 subscribers; https://feedly.com/i/subscription/feed/...)')
  assert.equal(result?.aggregator, 'Feedly')
  assert.equal(result?.subscribers, 42)
})

test('parseRssSubscribers: Feedbin subscriber count', () => {
  const result = parseRssSubscribers('Feedbin feed-id:123456 - 7 subscribers')
  assert.equal(result?.aggregator, 'Feedbin')
  assert.equal(result?.subscribers, 7)
})

test('parseRssSubscribers: unknown UA returns null', () => {
  assert.equal(parseRssSubscribers('Mozilla/5.0'), null)
})

test('parseRssSubscribers: empty UA returns null', () => {
  assert.equal(parseRssSubscribers(''), null)
})

// sanitizeHitPayload: status field
const basePayload = { domain: 'example.com', path: '/', ip: '1.2.3.4' }

test('sanitizeHitPayload: accepts a valid status code', () => {
  const hit = sanitizeHitPayload({ ...basePayload, status: 404 })
  assert.equal(hit.status, 404)
})

test('sanitizeHitPayload: rejects a non-integer status', () => {
  const hit = sanitizeHitPayload({ ...basePayload, status: '404' })
  assert.equal(hit.status, undefined)
})

test('sanitizeHitPayload: rejects an out-of-range status', () => {
  const hit = sanitizeHitPayload({ ...basePayload, status: 99 })
  assert.equal(hit.status, undefined)
  assert.equal(sanitizeHitPayload({ ...basePayload, status: 600 }).status, undefined)
})

test('sanitizeHitPayload: missing status is fine', () => {
  const hit = sanitizeHitPayload(basePayload)
  assert.equal(hit.status, undefined)
})

// botSignals / BOT_DETECTORS - pathVelocity (the only detector - status is
// irrelevant, only breadth of distinct pages counts)
const hitAt = (ts, path, status = 200) => ({ ts, path, status })

test('botSignals: 4 distinct paths within 15s is flagged', () => {
  const hits = [
    hitAt(0, '/now'), hitAt(4000, '/friends'), hitAt(8000, '/ideas'), hitAt(12000, '/uses')
  ]
  assert.deepEqual(botSignals(hits), ['rapid multi-page crawl'])
})

test('botSignals: 4 distinct paths with mixed status within 15s is flagged (status is irrelevant)', () => {
  const hits = [
    hitAt(0, '/now', 200), hitAt(4000, '/friends', 404), hitAt(8000, '/ideas', 200), hitAt(12000, '/uses', 404)
  ]
  assert.deepEqual(botSignals(hits), ['rapid multi-page crawl'])
})

test('botSignals: same path repeated many times is NOT flagged (Rando reroll case)', () => {
  const hits = Array.from({ length: 10 }, (_, i) => hitAt(i * 1000, '/'))
  assert.deepEqual(botSignals(hits), [])
})

test('botSignals: same path 404ing repeatedly is also NOT flagged - diversity, not repetition, is the signal', () => {
  const hits = [hitAt(0, '/dead', 404), hitAt(4000, '/dead', 404), hitAt(8000, '/dead', 404), hitAt(12000, '/dead', 404)]
  assert.deepEqual(botSignals(hits), [])
})

test('botSignals: 4 distinct paths spread across more than 15s is NOT flagged', () => {
  const hits = [
    hitAt(0, '/now'), hitAt(6000, '/friends'), hitAt(12000, '/ideas'), hitAt(18000, '/uses')
  ]
  assert.deepEqual(botSignals(hits), [])
})

test('botSignals: 3 distinct paths within 15s is NOT enough', () => {
  const hits = [hitAt(0, '/now'), hitAt(4000, '/friends'), hitAt(8000, '/ideas')]
  assert.deepEqual(botSignals(hits), [])
})

// getBotFlaggedIps
test('getBotFlaggedIps: flags only the IP matching a burst pattern', () => {
  const hits = [
    { ip_hash: 'bot-ip', ...hitAt(0, '/now') },
    { ip_hash: 'bot-ip', ...hitAt(4000, '/friends') },
    { ip_hash: 'bot-ip', ...hitAt(8000, '/ideas') },
    { ip_hash: 'bot-ip', ...hitAt(12000, '/uses') },
    { ip_hash: 'human-ip', ...hitAt(0, '/') },
    { ip_hash: 'human-ip', ...hitAt(20000, '/about') }
  ]
  const flagged = getBotFlaggedIps(hits)
  assert.equal(flagged.has('bot-ip'), true)
  assert.equal(flagged.has('human-ip'), false)
})

test('getBotFlaggedIps: hits are grouped and sorted per IP regardless of input order', () => {
  const hits = [
    { ip_hash: 'bot-ip', ...hitAt(12000, '/uses') },
    { ip_hash: 'bot-ip', ...hitAt(0, '/now') },
    { ip_hash: 'bot-ip', ...hitAt(8000, '/ideas') },
    { ip_hash: 'bot-ip', ...hitAt(4000, '/friends') }
  ]
  assert.equal(getBotFlaggedIps(hits).has('bot-ip'), true)
})

test('getBotFlaggedIps: ignores hits with no ip_hash', () => {
  const hits = [hitAt(0, '/now'), hitAt(4000, '/friends'), hitAt(8000, '/ideas'), hitAt(12000, '/uses')]
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

// getBotFlaggedIps: ASN-pooled path-velocity burst - catches a scanner or
// content scraper rotating through several IPs on one hosting provider or
// residential ISP (one page per IP), where no single IP alone crosses the
// per-IP distinct-path threshold.
// seen dec 2026: a scraper on a pool of chinese home connections walked
// every tag page, a new ip per page, a page every few minutes. too slow
// for any burst, but no person sends a different ip to each page
const MINUTE = 60 * 1000
const TAGS = ['art', 'birds', 'cake', 'design', 'food', 'history', 'music', 'pets', 'poetry', 'rss', 'trees', 'writing']

test('getBotFlaggedIps: a pool of ips on one network, one page each, slowly, is flagged', () => {
  const hits = TAGS.map((tag, i) => ({ ip_hash: `pool-${i}`, asn: 4134, ...hitAt(i * 3 * MINUTE, `/tags/${tag}`) }))
  const flagged = getBotFlaggedIps(hits)
  for (let i = 0; i < TAGS.length; i++) assert.equal(flagged.has(`pool-${i}`), true)
})

test('getBotFlaggedIps: one reader wandering a dozen pages slowly is not', () => {
  const hits = TAGS.map((tag, i) => ({ ip_hash: 'reader', asn: 7922, ...hitAt(i * 20 * MINUTE, `/tags/${tag}`) }))
  assert.equal(getBotFlaggedIps(hits).has('reader'), false)
})

// a link going around: lots of people on one big isp, all on the same page
test('getBotFlaggedIps: many people on one network landing on the same page are not', () => {
  const hits = TAGS.map((tag, i) => ({ ip_hash: `person-${i}`, asn: 7922, ...hitAt(i * 3 * MINUTE, '/') }))
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

// checking their own blog: the homepage, then their roll, from one ip
test('getBotFlaggedIps: people on one network each looking up their own blog are not', () => {
  const hits = TAGS.flatMap((tag, i) => [
    { ip_hash: `blogger-${i}`, asn: 7922, ...hitAt(i * 3 * MINUTE, '/') },
    { ip_hash: `blogger-${i}`, asn: 7922, ...hitAt(i * 3 * MINUTE + 5000, `/?domain=${tag}.example`) }
  ])
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

test('getBotFlaggedIps: 4 IPs on the same ASN each loading one distinct page in the burst are all flagged', () => {
  const hits = [
    { ip_hash: 'ip-1', asn: 'AS1234', ...hitAt(0, '/a') },
    { ip_hash: 'ip-2', asn: 'AS1234', ...hitAt(4000, '/b') },
    { ip_hash: 'ip-3', asn: 'AS1234', ...hitAt(8000, '/c') },
    { ip_hash: 'ip-4', asn: 'AS1234', ...hitAt(12000, '/d') }
  ]
  const flagged = getBotFlaggedIps(hits)
  for (const ip of ['ip-1', 'ip-2', 'ip-3', 'ip-4']) assert.equal(flagged.has(ip), true)
})

test('getBotFlaggedIps: ASN pooling ignores status - a mix of 200s and 404s across the ASN still counts as a distinct-path burst', () => {
  const hits = [
    { ip_hash: 'ip-1', asn: 'AS1234', ...hitAt(0, '/a', 200) },
    { ip_hash: 'ip-2', asn: 'AS1234', ...hitAt(4000, '/b', 404) },
    { ip_hash: 'ip-3', asn: 'AS1234', ...hitAt(8000, '/c', 200) },
    { ip_hash: 'ip-4', asn: 'AS1234', ...hitAt(12000, '/d', 404) }
  ]
  const flagged = getBotFlaggedIps(hits)
  for (const ip of ['ip-1', 'ip-2', 'ip-3', 'ip-4']) assert.equal(flagged.has(ip), true)
})

test('getBotFlaggedIps: an IP on the same ASN but outside the triggering window is not flagged', () => {
  const hits = [
    { ip_hash: 'ip-1', asn: 'AS1234', ...hitAt(0, '/a') },
    { ip_hash: 'ip-2', asn: 'AS1234', ...hitAt(4000, '/b') },
    { ip_hash: 'ip-3', asn: 'AS1234', ...hitAt(8000, '/c') },
    { ip_hash: 'ip-4', asn: 'AS1234', ...hitAt(12000, '/d') },
    { ip_hash: 'late-ip', asn: 'AS1234', ...hitAt(120000, '/e') }
  ]
  assert.equal(getBotFlaggedIps(hits).has('late-ip'), false)
})

test('getBotFlaggedIps: 3 distinct paths across an ASN is not enough to flag anyone', () => {
  const hits = [
    { ip_hash: 'ip-1', asn: 'AS1234', ...hitAt(0, '/a') },
    { ip_hash: 'ip-2', asn: 'AS1234', ...hitAt(4000, '/b') },
    { ip_hash: 'ip-3', asn: 'AS1234', ...hitAt(8000, '/c') }
  ]
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

test('getBotFlaggedIps: several IPs on the same ASN all loading the SAME path is NOT pooled as a burst (e.g. an ISP full of real visitors hitting the homepage)', () => {
  const hits = [
    { ip_hash: 'ip-1', asn: 'AS1234', ...hitAt(0, '/') },
    { ip_hash: 'ip-2', asn: 'AS1234', ...hitAt(4000, '/') },
    { ip_hash: 'ip-3', asn: 'AS1234', ...hitAt(8000, '/') },
    { ip_hash: 'ip-4', asn: 'AS1234', ...hitAt(12000, '/') }
  ]
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

test('getBotFlaggedIps: hits with no asn are ignored by ASN pooling without crashing', () => {
  const hits = [
    { ip_hash: 'ip-1', ...hitAt(0, '/a') },
    { ip_hash: 'ip-2', ...hitAt(4000, '/b') },
    { ip_hash: 'ip-3', ...hitAt(8000, '/c') }
  ]
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

// getBotFlaggedIps: city-pooled path-velocity burst - catches a residential
// proxy pool, where every request comes from a genuinely different IP *and*
// a genuinely different ASN (different home ISPs), so ASN pooling never
// sees more than 1-2 hits from any single ASN either. City is usually the
// one thing a proxy pool doesn't randomize away.
test('getBotFlaggedIps: 4 IPs in the same city, different ASNs, each loading one distinct page in the burst are all flagged', () => {
  const hits = [
    { ip_hash: 'ip-1', country: 'US', city: 'Orem', asn: 'AS1', ...hitAt(0, '/a') },
    { ip_hash: 'ip-2', country: 'US', city: 'Orem', asn: 'AS2', ...hitAt(4000, '/b') },
    { ip_hash: 'ip-3', country: 'US', city: 'Orem', asn: 'AS3', ...hitAt(8000, '/c') },
    { ip_hash: 'ip-4', country: 'US', city: 'Orem', asn: 'AS4', ...hitAt(12000, '/d') }
  ]
  const flagged = getBotFlaggedIps(hits)
  for (const ip of ['ip-1', 'ip-2', 'ip-3', 'ip-4']) assert.equal(flagged.has(ip), true)
})

test('getBotFlaggedIps: same city name in different countries is not pooled together', () => {
  const hits = [
    { ip_hash: 'ip-1', country: 'US', city: 'Paris', asn: 'AS1', ...hitAt(0, '/a') },
    { ip_hash: 'ip-2', country: 'FR', city: 'Paris', asn: 'AS2', ...hitAt(4000, '/b') },
    { ip_hash: 'ip-3', country: 'US', city: 'Paris', asn: 'AS3', ...hitAt(8000, '/c') },
    { ip_hash: 'ip-4', country: 'FR', city: 'Paris', asn: 'AS4', ...hitAt(12000, '/d') }
  ]
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

test('getBotFlaggedIps: several IPs in the same city all loading the SAME path is NOT pooled as a burst', () => {
  const hits = [
    { ip_hash: 'ip-1', country: 'US', city: 'Orem', asn: 'AS1', ...hitAt(0, '/') },
    { ip_hash: 'ip-2', country: 'US', city: 'Orem', asn: 'AS2', ...hitAt(4000, '/') },
    { ip_hash: 'ip-3', country: 'US', city: 'Orem', asn: 'AS3', ...hitAt(8000, '/') },
    { ip_hash: 'ip-4', country: 'US', city: 'Orem', asn: 'AS4', ...hitAt(12000, '/') }
  ]
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

test('getBotFlaggedIps: hits with no city are ignored by city pooling without crashing', () => {
  const hits = [
    { ip_hash: 'ip-1', country: 'US', ...hitAt(0, '/a') },
    { ip_hash: 'ip-2', country: 'US', ...hitAt(4000, '/b') },
    { ip_hash: 'ip-3', country: 'US', ...hitAt(8000, '/c') }
  ]
  assert.equal(getBotFlaggedIps(hits).size, 0)
})

// getBotFlaggedIps: explicit semantics tests, per external review
// (flagging is per-IP-for-the-whole-window, and bots/totalHits are both
// hit-counts, not visitor-counts - see the comment in index.js)
test('getBotFlaggedIps: 4 hits in one burst is one flagged IP, which becomes 4 excluded/bot hits downstream', () => {
  const hits = [
    { ip_hash: 'bot-ip', ...hitAt(0, '/now') },
    { ip_hash: 'bot-ip', ...hitAt(4000, '/friends') },
    { ip_hash: 'bot-ip', ...hitAt(8000, '/ideas') },
    { ip_hash: 'bot-ip', ...hitAt(12000, '/uses') }
  ]
  const flagged = getBotFlaggedIps(hits)
  assert.equal(flagged.size, 1)
  // This is the exact check handleAnalyticsData uses per-hit to decide
  // exclusion - confirming it yields 4 excluded hits, not 1, since bots/
  // totalHits are hit-counts (matching incrementBotCount's pre-existing
  // per-hit semantics), not unique-visitor counts.
  const excludedHits = hits.filter(h => flagged.has(h.ip_hash))
  assert.equal(excludedHits.length, 4)
})

test('getBotFlaggedIps: flags an IP for its whole window, including hits well before the burst that triggered it', () => {
  const hits = [
    { ip_hash: 'shared-ip', ...hitAt(0, '/normal-page-1') },
    { ip_hash: 'shared-ip', ...hitAt(60000, '/normal-page-2') },
    // burst starts one minute later
    { ip_hash: 'shared-ip', ...hitAt(120000, '/now') },
    { ip_hash: 'shared-ip', ...hitAt(124000, '/friends') },
    { ip_hash: 'shared-ip', ...hitAt(128000, '/ideas') },
    { ip_hash: 'shared-ip', ...hitAt(132000, '/uses') }
  ]
  const flagged = getBotFlaggedIps(hits)
  assert.equal(flagged.has('shared-ip'), true)
  // Deliberate: the two early, individually unremarkable hits get excluded
  // too, not just the 4 burst hits - there's no way to draw a clean line
  // mid-visitor between "before" and "after" they were confirmed automated.
  const excludedHits = hits.filter(h => flagged.has(h.ip_hash))
  assert.equal(excludedHits.length, 6)
})

test('hashIp: same ip and salt gives the same hash, so a visitor groups', async () => {
  assert.equal(await hashIp('1.2.3.4', 'pepper'), await hashIp('1.2.3.4', 'pepper'))
})

test('hashIp: different ips under one salt differ', async () => {
  assert.notEqual(await hashIp('1.2.3.4', 'pepper'), await hashIp('1.2.3.5', 'pepper'))
})

test('hashIp: the salt actually participates - same ip, different salt', async () => {
  assert.notEqual(await hashIp('1.2.3.4', 'pepper'), await hashIp('1.2.3.4', 'oregano'))
})

test('hashIp: output is 16 hex chars (8 bytes), unchanged by salting', async () => {
  assert.match(await hashIp('1.2.3.4', 'pepper'), /^[0-9a-f]{16}$/)
})

// The failure that matters: deploy without setting IP_SALT and an unsalted
// hash would look exactly like a salted one in the table while protecting
// nothing. Null instead, which every detector already skips.
test('hashIp: no salt returns null rather than an unsalted hash', async () => {
  assert.equal(await hashIp('1.2.3.4', undefined), null)
  assert.equal(await hashIp('1.2.3.4', ''), null)
})

// Without a separator, salt 'ab' + ip 'c1.2.3.4' would hash identically to
// salt 'abc' + ip '1.2.3.4'. Irrelevant with one fixed salt, free to rule out.
test('hashIp: sliding the salt/ip boundary does not collide', async () => {
  assert.notEqual(await hashIp('1.2.3.4', 'abc'), await hashIp('c1.2.3.4', 'ab'))
})

test('hashIp: ipv6 addresses hash fine', async () => {
  const hash = await hashIp('2606:4700:4700::1111', 'pepper')
  assert.match(hash, /^[0-9a-f]{16}$/)
  assert.notEqual(hash, await hashIp('2606:4700:4700::1001', 'pepper'))
})

// isScriptedHit
test('isScriptedHit: HTTP/1.1 page hit is a script; HTTP/2, HTTP/3 and unknown are not', () => {
  assert.equal(isScriptedHit({ http_protocol: 'HTTP/1.1' }), true)
  assert.equal(isScriptedHit({ http_protocol: 'HTTP/2' }), false)
  assert.equal(isScriptedHit({ http_protocol: 'HTTP/3' }), false)
  assert.equal(isScriptedHit({ http_protocol: null }), false)
})

test('isScriptedHit: feed fetches over HTTP/1.1 are readers, not scripts', () => {
  assert.equal(isScriptedHit({ http_protocol: 'HTTP/1.1', rss_feed: 'main' }), false)
})

const DAY = 86400000
const poll = (feed, ip, day) => ({ rss_feed: feed, ip_hash: ip, ts: Date.UTC(2026, 10, 1) + day * DAY })

test('countRssReaders: same ip on 3 days is a reader, a one-off crawler is not', () => {
  const hits = [
    poll('/m/ton.xml', 'ton', 0), poll('/m/ton.xml', 'ton', 0), poll('/m/ton.xml', 'ton', 1), poll('/m/ton.xml', 'ton', 2),
    ...['/m/a.xml', '/m/b.xml', '/m/c.xml'].map(f => poll(f, 'meta', 0)),
    poll('/m/ton.xml', 'twice', 0), poll('/m/ton.xml', 'twice', 5)
  ]
  assert.deepEqual(countRssReaders(hits), { '/m/ton.xml': 1 })
})

test('countRssReaders: page hits and hashless rows never count', () => {
  const hits = [0, 1, 2].flatMap(d => [{ ip_hash: 'x', ts: Date.UTC(2026, 10, 1) + d * DAY }, poll('/f', null, d)])
  assert.deepEqual(countRssReaders(hits), {})
})

// hosting networks on two bloggers' blocklists (adactio, dracos, dec 2026)
// that sent us 13,000 page views in three months; names are cloudflare's
const HOSTING_ASNS = [48090, 36352, 212238, 216014, 22773, 31898, 21859, 18779, 211680, 207990, 55286, 203020, 197769,
  213230, 212317, 62874, 393886, 216071, 30058, 263740, 204287, 7979, 201341, 132817, 134450, 44051]
test('isDatacenter: hosting networks from the bloggers\' blocklists are bots', () => {
  for (const asn of HOSTING_ASNS) assert.equal(isDatacenter(asn), true, `AS${asn}`)
})

// the same lists name home isps, whose readers are people
test('isDatacenter: home and mobile isps are not bots', () => {
  for (const asn of [4134, 4837, 9808, 45899]) assert.equal(isDatacenter(asn), false, `AS${asn}`)
})

// seen dec 2026: scanners hunting claude code config, which can hold keys
test('isBot: probes for claude code config are bots', () => {
  assert.equal(isBot('/.claude/settings.json', 'Mozilla/5.0'), true)
  assert.equal(isBot('/.claude/settings.local.json', 'Mozilla/5.0'), true)
  assert.equal(isBot('/CLAUDE.md', 'Mozilla/5.0'), true)
  assert.equal(isBot('/posts/what-claude-wrote', 'Mozilla/5.0'), false)
})
