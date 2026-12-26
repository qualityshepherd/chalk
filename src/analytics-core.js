// filters because BOTS ARE FUCKING FUN...

const BOT_PREFIXES = [
  '/account/', '/api/v1', '/back/', '/bak/', '/billing/', '/cgi-bin/', '/checkout',
  '/conf.d/', '/donate', '/env', '/error/', '/etc/', '/favicon', '/file-upload', '/fileupload',
  '/files/', '/form/', '/import/', '/info', '/ip', '/log/', '/login',
  '/manifest.json', '/mcp', '/officialsite', '/old/', '/opt/', '/order/', '/php-cgi', '/phpinfo', '/plans/',
  '/proc/', '/register', '/rest/', '/restore/', '/robots.txt', '/root/', '/shop/', '/sitemap', '/sse',
  '/storage/', '/subscribe', '/temp', '/test', '/tmp', '/upload',
  '/v1/', '/v2/', '/v3/', '/var/', '/vendor', '/wallet/', '/webhook/', '/wp-'
]

const BOT_PATHS = [
  '%24', '%3c', '%3e', '%40vite', '%7b', '${', '../', '..\\', '<', '"/',
  '.asp', '.aspx', '.aws', '.claude/', '.ds_store', '.env',
  '.git', '.npmrc', '.php', '.sql', '.svn', '.vscode',
  '@vite', 'actuator', 'admin', 'alvin9999', 'backup',
  'cgi-bin', 'claude.md', 'composer.json', 'computemetadata', 'config',
  'console/', 'credentials', 'debug.log',
  'ediscovery', 'ecp/current', 'graphql',
  'https%3a', 'latest/meta-data', 'login.action',
  'meta-inf', 'metadata/', 'nodeinfo', 'package.json',
  'passwd', 'php_info', 'phpinfo', 'pom.properties', 'requirements.txt',
  'rest_route=', 'security.txt', 'server-status', 'setup', 'shell',
  'statistics.json', 'swagger', 'telescope',
  'trace.axd', 'wp-', '/wp/', 'xmlrpc', 'application.zip', 'latest.zip', 'public_html.rar'
]

const BOT_UAS = [
  'akkoma', 'blogroll/', 'discordbot', 'facebookexternalhit', 'linkexpander',
  'mastodon', 'misskey', 'pleroma', 'preview', 'slackbot', 'twitterbot'
]

const BOT_ASNS = new Set([
  8075, // Microsoft Azure
  14061, // DigitalOcean
  14618, // AWS
  15169, // Google Cloud
  19527, // Google (crawlers, from data center cities only)
  43515, // Google (crawlers, from data center cities only)
  16276, // OVH
  16509, // AWS
  19551, // Incapsula
  20473, // Vultr
  24940, // Hetzner
  51167, // Contabo (very common scanner source)
  9009, // M247 (Romanian provider, tons of scanner traffic)
  63949, // Linode/Akamai
  211590, // Scaleway - Paris scanner
  396982, // Google Cloud
  136907, // Huawei Cloud (Singapore)
  55990, // Huawei Public Cloud (Beijing)
  132203, // Aceville / Collyer Quay cloud (Singapore, Santa Clara)
  150436, // BytePlus (ByteDance cloud)
  4811, // Volcano Engine (ByteDance cloud, Beijing)
  45090, // Tencent Cloud
  400940, // Railway (app hosting platform)
  47583, // Hostinger
  136557, // Host Universal
  205544, // Leaseweb
  197540, // netcup
  53667, // FranTech Solutions (BuyVM)
  12574, // Hosting.de
  202422, // G-Core Labs
  140641, // Cloudtechtiq Technologies
  34343, // Base IP B.V.
  23033, // Wowrack.com
  209366, // SEMrush (SEO crawler)
  32934, // Meta (crawlers, link previews)
  13238, // Yandex (search crawler)
  37963, // Aliyun Computing Co. LTD (Alibaba Cloud China)
  45102, // Alibaba (US) Technology Co., Ltd.
  24429, // Zhejiang Taobao Network Co., Ltd.
  // from adactio's and dracos's blocklists, dec 2026, seen in our hits
  48090, // TECHOFF SRV LIMITED
  36352, // SolaDrive LLC
  212238, // code200, UAB (proxies)
  393886, // UAB code200
  30058, // UAB code200
  216014, // BESTDC LIMITED
  22773, // siaIT d.o.o.
  31898, // Oracle Cloud
  21859, // Zenlayer
  18779, // EGIHosting
  211680, // INAP
  207990, // truview LLC (HostRoyale)
  203020, // truview LLC (HostRoyale)
  204287, // HostRoyale LLC
  134450, // Aventice (HostRoyale)
  55286, // Server Mania
  197769, // Virtualine Technologies
  213230, // Hetzner
  212317, // Hetzner
  62874, // Wookra
  216071, // SERVERS TECH FZCO
  263740, // VA Servers
  7979, // Servers.com
  201341, // trafficforce, UAB
  132817, // DZCRD Networks
  44051 // Fornex Hosting
])

// Known RSS aggregator UA patterns that include subscriber counts
const RSS_SUBSCRIBER_PATTERNS = [
  { re: /Feedbin feed-id:\S+ - (\d+) subscribers?/i, name: 'Feedbin' },
  // Real UA is "NewsBlur Feed Fetcher - 1 subscriber - https://..." - no "NewsBlur/N"
  { re: /NewsBlur.*?(\d+) subscribers?/i, name: 'NewsBlur' },
  // Real UA is "Inoreader/1.0 (+http://...feed-fetcher; 1 subscribers; )" - no "+"
  // before the count and no ")" right after it, unlike what this used to require
  { re: /inoreader\.com.*?(\d+) subscribers?/i, name: 'Inoreader' },
  { re: /The Old Reader.*?(\d+) subscribers?/i, name: 'TheOldReader' },
  { re: /Feedly\/1\.0 \((\d+) subscribers?/i, name: 'Feedly' },
  { re: /Birchfeed.*?(\d+) subscribers?/i, name: 'Birchfeed' }
]

export const parseRssSubscribers = (ua) => {
  if (!ua) return null
  for (const { re, name } of RSS_SUBSCRIBER_PATTERNS) {
    const match = ua.match(re)
    if (match) return { aggregator: name, subscribers: parseInt(match[1], 10) }
  }
  return null
}

// AI crawlers/agents fetching RSS feeds, from Cloudflare Radar's bot list
// (cloudflare.com/radar/bots). Order matters - check the "-User"/"Extended"
// agent tokens before the plain crawler token where one contains the other
// (e.g. "ChatGPT-User" before "GPTBot" doesn't matter here, but keep this
// pattern if we ever add overlapping names).
const RSS_CLIENT_PATTERNS = [
  { re: /ChatGPT-User/i, name: 'ChatGPT-User' },
  { re: /OAI-SearchBot/i, name: 'OAI-SearchBot' },
  { re: /GPTBot/i, name: 'GPTBot' },
  { re: /Claude-User/i, name: 'Claude-User' },
  { re: /Claude-SearchBot/i, name: 'Claude-SearchBot' },
  { re: /ClaudeBot/i, name: 'ClaudeBot' },
  { re: /Perplexity-User/i, name: 'Perplexity-User' },
  { re: /PerplexityBot/i, name: 'PerplexityBot' },
  { re: /Google-Extended/i, name: 'Gemini' },
  { re: /Googlebot-Image/i, name: 'Googlebot-Image' },
  { re: /Googlebot-Video/i, name: 'Googlebot-Video' },
  { re: /Googlebot-News/i, name: 'Googlebot-News' },
  { re: /Googlebot/i, name: 'Googlebot' },
  { re: /bingbot/i, name: 'Bingbot' },
  { re: /Bytespider/i, name: 'Bytespider' },
  { re: /Amazonbot/i, name: 'Amazonbot' },
  { re: /DuckAssistBot/i, name: 'DuckAssistBot' },
  { re: /DuckDuckBot/i, name: 'DuckDuckBot' },
  { re: /Applebot-Extended/i, name: 'Applebot-Extended' },
  { re: /Applebot/i, name: 'Applebot' },
  { re: /CCBot/i, name: 'CCBot' },
  { re: /meta-externalagent/i, name: 'Meta-ExternalAgent' },
  { re: /facebookexternalhit/i, name: 'Facebook' },
  // Other search engines
  { re: /YandexBot/i, name: 'YandexBot' },
  { re: /Baiduspider/i, name: 'Baiduspider' },
  { re: /PetalBot/i, name: 'PetalBot' },
  { re: /SeznamBot/i, name: 'SeznamBot' },
  { re: /Exabot/i, name: 'Exabot' },
  { re: /SeekportBot/i, name: 'SeekportBot' },
  { re: /Sogou/i, name: 'Sogou' },
  { re: /MojeekBot/i, name: 'MojeekBot' },
  { re: /Qwantify/i, name: 'Qwant' },
  // SEO/backlink crawlers
  { re: /AhrefsBot/i, name: 'AhrefsBot' },
  { re: /SemrushBot/i, name: 'SemrushBot' },
  { re: /MJ12bot/i, name: 'MJ12bot' },
  { re: /DotBot/i, name: 'DotBot' },
  { re: /BLEXBot/i, name: 'BLEXBot' },
  { re: /DataForSeoBot/i, name: 'DataForSeoBot' },
  // AI training-data / content-extraction crawlers
  { re: /Diffbot/i, name: 'Diffbot' },
  { re: /ImagesiftBot/i, name: 'ImagesiftBot' },
  { re: /Omgilibot|Omgili/i, name: 'Omgili' },
  { re: /FriendlyCrawler/i, name: 'FriendlyCrawler' },
  { re: /Timpibot/i, name: 'Timpibot' },
  { re: /YouBot/i, name: 'YouBot' },
  // Feed readers / podcast apps - not AI crawlers, just not named yet.
  // Found by sampling real "Unknown" UAs via rss_unknown_ua.
  { re: /RSScal/i, name: 'RSScal' },
  { re: /Spotify/i, name: 'Spotify' },
  { re: /FreshRSS/i, name: 'FreshRSS' },
  { re: /iTMS/i, name: 'iTMS' },
  { re: /SpaceCowboys/i, name: 'SpaceCowboys' },
  { re: /davefeedread/i, name: 'davefeedread' },
  { re: /HypeScroll/i, name: 'HypeScroll' },
  { re: /CapyReader/i, name: 'CapyReader' },
  { re: /BriskBot/i, name: 'BriskBot' },
  { re: /Feedstand/i, name: 'Feedstand' }
]

// Classifies who's actually fetching an RSS feed - a named AI crawler/agent,
// a known human aggregator (Feedly, NewsBlur, etc via the subscriber-count
// patterns above), or Unknown. Only meaningful for rss_feed hits - callers
// gate on that.
export const classifyRssClient = (ua) => {
  if (!ua) return 'Unknown'
  for (const { re, name } of RSS_CLIENT_PATTERNS) {
    if (re.test(ua)) return name
  }
  const subs = parseRssSubscribers(ua)
  if (subs) return subs.aggregator
  return 'Unknown'
}

const MOBILE_RE = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|mobile/i

export const parseDevice = (ua) => {
  if (!ua) return 'desktop'
  return MOBILE_RE.test(ua) ? 'mobile' : 'desktop'
}

// a probe percent-encoded gets past the plain patterns, so check both
const decoded = path => {
  try { return decodeURIComponent(path) } catch { return path }
}

export const isBot = (path, ua = '') => {
  const lower = path.toLowerCase()
  const plain = decoded(lower)
  return BOT_PREFIXES.some(prefix => lower.startsWith(prefix)) ||
    BOT_PATHS.some(pattern => lower.includes(pattern) || plain.includes(pattern)) ||
    BOT_UAS.some(botUa => ua.toLowerCase().includes(botUa))
}

export const isDatacenter = (asn) => asn && BOT_ASNS.has(Number(asn))

// A reader polls the same feed day after day; a crawler grabs it once and
// moves on. Same ip on minDays different UTC days = one reader. A floor,
// not a census: rotating ips undercount, shared NATs merge.
export const countRssReaders = (hits, minDays = 3) => {
  const seen = new Map()
  for (const h of hits) {
    if (!h.rss_feed || !h.ip_hash) continue
    const key = `${h.rss_feed}\n${h.ip_hash}`
    if (!seen.has(key)) seen.set(key, new Set())
    seen.get(key).add(new Date(h.ts).toISOString().slice(0, 10))
  }
  const readers = {}
  for (const [key, days] of seen) {
    if (days.size < minDays) continue
    const feed = key.slice(0, key.indexOf('\n'))
    readers[feed] = (readers[feed] || 0) + 1
  }
  return readers
}

// Read-time, not ingest-time: the rows stay, so this is reversible and
// applies to history. Real browsers reach Cloudflare over HTTP/2 or 3;
// HTTP/1.1 on a page is a script. Feeds are exempt - readers use 1.1 legitimately.
export const isScriptedHit = (hit) => !hit.rss_feed && hit.http_protocol === 'HTTP/1.1'

// Salted because unsalted this reverses trivially - IPv4 is 2^32 addresses,
// the whole space rainbow-tables in minutes, and truncating to 8 bytes
// doesn't help since you build the table truncated too.
//
// null when there's no salt, rather than hashing without one - that would
// look identical in the table while protecting nothing. Every detector
// already skips rows with no ip_hash, so a missing secret visibly zeroes
// uniques rather than quietly faking anonymity.
export const hashIp = async (ip, salt) => {
  if (!salt) return null
  // \n can't appear in an address, so no two salt+ip pairs collide by
  // sliding the boundary between them
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}\n${ip}`))
  return Array.from(new Uint8Array(digest)).slice(0, 8).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i

// domain gets rendered into the dashboard's nav bar - beyond the escapeHtml
// fix on the render side, rejecting anything that isn't hostname-shaped at
// ingestion means a leaked HIT_SECRET can't be used to plant something
// unexpected in the domains table in the first place.
export const isValidDomain = (domain) =>
  typeof domain === 'string' && domain.length > 0 && domain.length <= 253 && DOMAIN_RE.test(domain)

const isBoundedString = (v, maxLen) => typeof v === 'string' && v.length <= maxLen

const CLOCK_SKEW_MS = 5 * 60 * 1000

// Hits are forwarded immediately by trusted first-party Workers with
// accurate clocks, so legitimate skew should be near-zero - this bounds
// how far a caller-supplied ts can diverge from server receipt time,
// falling back rather than rejecting since a bad timestamp doesn't mean
// the rest of the hit is illegitimate.
export const sanitizeTimestamp = (ts, now = Date.now()) => {
  if (!Number.isSafeInteger(ts)) return now
  if (Math.abs(now - ts) > CLOCK_SKEW_MS) return now
  return ts
}

// Validates and bounds every /hit field before it reaches classification
// (isBot/isDatacenter) or D1 storage. Without this, a non-string path/ua
// could 500 the endpoint (isBot calls .toLowerCase() on both), and any
// field could otherwise be stored at unbounded size.
export const sanitizeHitPayload = (payload, now = Date.now()) => {
  const {
    domain, path, country, city, region, referrer, asn, ua, ip,
    rss_feed: rssFeed, ts, as_organization: asOrganization, http_protocol: httpProtocol, status, signals
  } = payload || {}

  if (!isValidDomain(domain)) return null
  if (!isBoundedString(path, 2048) || path.length === 0) return null
  if (!isBoundedString(ip, 64) || ip.length === 0) return null

  const bounded = (v, maxLen) => (isBoundedString(v, maxLen) ? v : undefined)

  return {
    domain,
    path,
    ip,
    ts: sanitizeTimestamp(ts, now),
    country: bounded(country, 100),
    city: bounded(city, 100),
    region: bounded(region, 100),
    referrer: bounded(referrer, 2000),
    ua: bounded(ua, 1000) || '',
    asn: Number.isInteger(asn) ? asn : undefined,
    rssFeed: bounded(rssFeed, 200),
    asOrganization: bounded(asOrganization, 200),
    httpProtocol: bounded(httpProtocol, 20),
    status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined,
    signals: boundedSignals(signals)
  }
}

const SIGNAL_FIELDS = ['fetchMode', 'fetchDest', 'fetchSite', 'fetchUser', 'lang', 'accept', 'encoding', 'clientHints', 'platform', 'upgrade', 'priority', 'tlsVersion', 'tlsGroup', 'tlsCiphers', 'tlsExtensions', 'tlsHelloLength']

// only the fields browserSignals reads, strings cut short, rtt a number
const boundedSignals = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const kept = {}
  for (const field of SIGNAL_FIELDS) if (typeof raw[field] === 'string') kept[field] = raw[field].slice(0, 300)
  if (Number.isFinite(raw.rtt)) kept.rtt = raw.rtt
  return kept
}

const shortHash = async (text) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest)).slice(0, 6).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

const cut = (value, max) => typeof value === 'string' && value ? value.slice(0, max) : null

// what a browser sends opening a page and a script often doesn't, boiled
// down. client names the tls software - every copy of one chrome shares it -
// so it says what's asking, never who
export const browserSignals = async (raw) => {
  if (!raw) return null
  const tls = [raw.tlsCiphers, raw.tlsExtensions, raw.tlsHelloLength]
  const encodings = String(raw.encoding || '').toLowerCase()
  return {
    mode: cut(raw.fetchMode, 20),
    dest: cut(raw.fetchDest, 20),
    site: cut(raw.fetchSite, 20),
    user: raw.fetchUser === '?1',
    lang: cut(String(raw.lang || '').split(',')[0].split(';')[0].trim(), 20),
    html: /text\/html/i.test(String(raw.accept || '')),
    enc: ['br', 'zstd'].filter(name => encodings.includes(name)).join(' ') || null,
    hints: Boolean(raw.clientHints),
    platform: cut(String(raw.platform || '').replace(/"/g, ''), 20),
    upgrade: raw.upgrade === '1',
    priority: Boolean(raw.priority),
    tls: cut(raw.tlsVersion, 10),
    group: cut(raw.tlsGroup, 30),
    client: tls.every(part => typeof part === 'string' && part) ? await shortHash(tls.join('\n')) : null,
    rtt: Number.isFinite(raw.rtt) ? Math.round(raw.rtt) : null
  }
}

const BURST_WINDOW_MS = 15 * 1000
const BURST_DISTINCT_PATH_THRESHOLD = 4

// Returns the first 15-second window (time-sorted hit list) satisfying the
// predicate, or null. O(n^2) in the worst case but n is one IP's (or one
// ASN's) hits in the requested range, never remotely large enough to matter.
const findBurstWindow = (hits, predicate) => {
  for (let i = 0; i < hits.length; i++) {
    const windowEnd = hits[i].ts + BURST_WINDOW_MS
    const window = hits.slice(i).filter(h => h.ts <= windowEnd)
    if (predicate(window)) return window
  }
  return null
}

const hasBurstMatching = (hits, predicate) => findBurstWindow(hits, predicate) !== null

// No real human loads 4+ distinct pages in 15 seconds, regardless of what
// those requests returned - a 404 mixed into a crawl is no less suspicious
// than a 200. Reusing one path repeatedly (e.g. Rando's reroll-by-refresh,
// or a scanner hammering the same dead endpoint) is deliberately NOT
// flagged here - only breadth of distinct pages counts, so a real visitor
// refreshing is never at risk.
const distinctPathBurst = (window) => new Set(window.map(h => h.path)).size >= BURST_DISTINCT_PATH_THRESHOLD

// Symmetric to HUMAN_DETECTORS (analyticsTemplate.js) but the opposite
// polarity: evidence a visitor is a bot, not evidence they're human.
// Deliberately behavioral (needs multiple hits) rather than per-hit, which
// is why it lives here as a separate pass over grouped hits instead of
// folding into isBot/isDatacenter - you can't know it's a burst until
// you've seen several hits arrive.
export const BOT_DETECTORS = [
  {
    name: 'pathVelocity',
    test: (hits) => hasBurstMatching(hits, distinctPathBurst),
    label: () => 'rapid multi-page crawl'
  }
]

export const botSignals = (hits) => BOT_DETECTORS.filter(d => d.test(hits)).map(d => d.label())

// Same distinct-path-burst rule as pathVelocity, but pooled across every IP
// sharing an ASN - catches a scanner rotating through a pool of addresses
// on one hosting provider or residential ISP, which no single-IP detector
// can see (each IP alone might only ever send 1-2 hits). Only the IPs
// actually present in the triggering window get flagged, not the whole
// ASN's traffic for the period - an ASN can be a hosting company or ISP
// with thousands of unrelated tenants, and the 15-second window is what
// keeps this safe: several genuinely different visitors on a shared ASN
// each loading a different one of your pages within 15 seconds isn't a
// realistic coincidence at this site's traffic volume.
const asnBurstFlaggedIps = (hits) => {
  const byAsn = new Map()
  for (const hit of hits) {
    if (!hit.asn || !hit.ip_hash) continue
    if (!byAsn.has(hit.asn)) byAsn.set(hit.asn, [])
    byAsn.get(hit.asn).push(hit)
  }
  const flagged = new Set()
  for (const asnHits of byAsn.values()) {
    asnHits.sort((a, b) => a.ts - b.ts)
    const window = findBurstWindow(asnHits, distinctPathBurst)
    if (window) for (const hit of window) flagged.add(hit.ip_hash)
  }
  return flagged
}

// Same idea again, pooled by city instead of ASN - catches a residential
// proxy pool, where every request comes from a genuinely different IP *and*
// a genuinely different ASN (different home ISPs), so neither pathVelocity
// nor asnBurstFlaggedIps ever sees more than 1-2 hits from any single
// bucket. Proxy pools are sold by region, so the city is usually the one
// thing that doesn't get randomized away. Keyed on country+city together -
// plenty of same-named cities exist in different countries.
const cityBurstFlaggedIps = (hits) => {
  const byCity = new Map()
  for (const hit of hits) {
    if (!hit.city || !hit.ip_hash) continue
    const key = `${hit.country}\n${hit.city}`
    if (!byCity.has(key)) byCity.set(key, [])
    byCity.get(key).push(hit)
  }
  const flagged = new Set()
  for (const cityHits of byCity.values()) {
    cityHits.sort((a, b) => a.ts - b.ts)
    const window = findBurstWindow(cityHits, distinctPathBurst)
    if (window) for (const hit of window) flagged.add(hit.ip_hash)
  }
  return flagged
}

// A proxy pool crawling slowly: one network, a fresh ip for each page, a
// page every few minutes, so no 15-second burst ever shows. A person keeps
// their ip and usually loads more than one page; a crowd from one big isp
// lands on the same page. 10 one-page ips on 10 different pages within six
// hours is neither
const POOL_WINDOW_MS = 6 * 60 * 60 * 1000
const POOL_MIN_PAGES = 10

const poolFlaggedIps = (hits) => {
  const hitsPerIp = new Map()
  for (const hit of hits) if (hit.ip_hash) hitsPerIp.set(hit.ip_hash, (hitsPerIp.get(hit.ip_hash) || 0) + 1)
  const byAsn = new Map()
  for (const hit of hits) {
    if (!hit.asn || hitsPerIp.get(hit.ip_hash) !== 1) continue
    if (!byAsn.has(hit.asn)) byAsn.set(hit.asn, [])
    byAsn.get(hit.asn).push(hit)
  }
  const flagged = new Set()
  for (const asnHits of byAsn.values()) {
    asnHits.sort((a, b) => a.ts - b.ts)
    for (let i = 0; i < asnHits.length; i++) {
      const window = asnHits.slice(i).filter(hit => hit.ts <= asnHits[i].ts + POOL_WINDOW_MS)
      if (new Set(window.map(hit => hit.path)).size >= POOL_MIN_PAGES) for (const hit of window) flagged.add(hit.ip_hash)
    }
  }
  return flagged
}

// Flags IPs, not hits - "this visitor acted like a bot somewhere in here,"
// not "this specific hit is a bot." Callers decide what to do with that.
// Exclude RSS/feed hits before calling - feed polling is already-expected
// automated traffic, not evidence of anything.
export const getBotFlaggedIps = (hits) => {
  const byIp = new Map()
  for (const hit of hits) {
    if (!hit.ip_hash) continue
    if (!byIp.has(hit.ip_hash)) byIp.set(hit.ip_hash, [])
    byIp.get(hit.ip_hash).push(hit)
  }
  const flagged = new Set()
  for (const [ip, ipHits] of byIp) {
    ipHits.sort((a, b) => a.ts - b.ts)
    if (botSignals(ipHits).length > 0) flagged.add(ip)
  }
  for (const ip of asnBurstFlaggedIps(hits)) flagged.add(ip)
  for (const ip of cityBurstFlaggedIps(hits)) flagged.add(ip)
  for (const ip of poolFlaggedIps(hits)) flagged.add(ip)
  return flagged
}
