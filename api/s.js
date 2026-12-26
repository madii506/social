// SOCIAL relay: every number on the page comes through here, read live from Jupiter and Solana.
const JUP = 'https://lite-api.jup.ag/tokens/v2';
const RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const isB58 = s => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const cache = new Map();

async function get(url, opt = {}, ttl = 0) {
  const k = url + (opt.body || '');
  const hit = cache.get(k); if (ttl && hit && Date.now() - hit.t < ttl) return hit.v;
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), opt.timeout || 8000);
  try {
    const r = await fetch(url, { ...opt, signal: ac.signal, headers: { 'content-type': 'application/json', accept: 'application/json', ...(opt.headers || {}) } });
    if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
    const v = await r.json(); if (ttl) cache.set(k, { t: Date.now(), v }); return v;
  } finally { clearTimeout(tm); }
}
async function rpc(body) {
  let err;
  for (const u of RPCS) { try { return await get(u, { method: 'POST', body: JSON.stringify(body), timeout: 9000 }); } catch (e) { err = e; } }
  throw err;
}

// ---------- launching: images and details to Vercel Blob, pump.fun create built by PumpPortal, signed in the visitor's wallet
const PUMPPORTAL = 'https://pumpportal.fun/api/trade-local';
const TAG = 'C18RTguzKBEUJhTP2wjjyYaubNEiPrabcaQxcxEf5Me5'; // every SOCIAL launch record carries a 0-lamport transfer here, so the chain is the index
const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const IMG = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const blobOn = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
async function blobPut(path, body, contentType) {
  if (globalThis.__socialPut) return globalThis.__socialPut(path, body, contentType);
  const { put } = await import('@vercel/blob');
  return (await put(path, body, { access: 'public', contentType, addRandomSuffix: true, cacheControlMaxAge: 31536000 })).url;
}
const bodyOf = req => { const b = req.body; if (!b) return {}; if (typeof b === 'string') { try { return JSON.parse(b); } catch { return {}; } } return b; };
const sniff = (buf, mime) => mime === 'image/png' ? buf[0] === 0x89 && buf[1] === 0x50 : mime === 'image/jpeg' ? buf[0] === 0xff && buf[1] === 0xd8 : mime === 'image/gif' ? buf.slice(0, 3).toString() === 'GIF' : buf.slice(8, 12).toString() === 'WEBP';
function link(u, hosts) {
  u = String(u || '').trim(); if (!u) return null;
  let x; try { x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); } catch { throw new Error(`"${u.slice(0, 40)}" is not a link.`); }
  if (x.protocol !== 'https:' && x.protocol !== 'http:') throw new Error('Links must start with https://');
  if (hosts && !hosts.some(h => x.hostname === h || x.hostname.endsWith('.' + h))) throw new Error(`Use a ${hosts[0]} link there.`);
  return x.href.slice(0, 200);
}
function rpcErr(e) {
  const m = String((e && (e.message || e)) || ''), logs = ((e && e.data && e.data.logs) || []).join(' ');
  if (/no record of a prior credit/i.test(m)) return 'This wallet has no SOL to pay for the launch.';
  if (/insufficient (lamports|funds)|0x1\b/i.test(m + ' ' + logs)) return 'Not enough SOL in this wallet for the launch and first buy.';
  if (/blockhash not found|block height exceeded/i.test(m)) return 'The transaction expired before it landed. Try again.';
  if (/signature verification/i.test(m)) return 'A signature did not match the transaction.';
  return m.replace(/^Transaction simulation failed:\s*/i, '').slice(0, 160) || 'Solana rejected the transaction.';
}
// ed25519 check with node's own crypto
import { verify as edVerify } from 'node:crypto';
const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
const b58d = s => { let n = 0n; for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error('b58'); n = n * 58n + BigInt(i); } const o = []; while (n > 0n) { o.unshift(Number(n % 256n)); n /= 256n; } for (const c of s) { if (c !== '1') break; o.unshift(0); } return Buffer.from(o); };
function anonOk(mint, pk, sig) { try { const k = b58d(pk), g = b58d(sig); if (k.length !== 32 || g.length !== 64) return false; return edVerify(null, Buffer.from('social:launch:' + mint), { key: Buffer.concat([SPKI, k]), format: 'der', type: 'spki' }, g); } catch { return false; } }
async function launches(force) {
  const hit = cache.get('launches'); if (hit && Date.now() - hit.t < (force ? 3000 : 20000)) return hit.v;
  const sg = await rpc({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [TAG, { limit: 200 }] });
  const sigs = ((sg && sg.result) || []).filter(x => !x.err).map(x => x.signature).slice(0, 120), recs = [];
  for (let i = 0; i < sigs.length; i += 30) {
    const batch = sigs.slice(i, i + 30).map((sig, k) => ({ jsonrpc: '2.0', id: k, method: 'getTransaction', params: [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }] }));
    const out = await get(RPCS[0], { method: 'POST', body: JSON.stringify(batch), timeout: 12000 }).catch(() => get(RPCS[1], { method: 'POST', body: JSON.stringify(batch), timeout: 12000 }));
    for (const r of (Array.isArray(out) ? out : [])) {
      const t = r && r.result; if (!t || (t.meta && t.meta.err)) continue;
      const msg = t.transaction && t.transaction.message, keys = (msg && msg.accountKeys) || [], payer = keys[0] && (keys[0].pubkey || keys[0]);
      const memo = ((msg && msg.instructions) || []).find(ix => ix.programId === MEMO || ix.program === 'spl-memo');
      const text = memo && (typeof memo.parsed === 'string' ? memo.parsed : null); if (!text) continue;
      const m = /^social:launch:1:([ps]):([1-9A-HJ-NP-Za-km-z]{32,44}):([1-9A-HJ-NP-Za-km-z]{32,44}):([1-9A-HJ-NP-Za-km-z]{80,90})$/.exec(text.trim()); if (!m) continue;
      recs.push({ venue: m[1] === 'p' ? 'pump.fun' : 'StonkFun', mint: m[2], anon: m[3], anonOk: anonOk(m[2], m[3], m[4]), payer, time: t.blockTime || null, sig: sigs[i + r.id] || null });
    }
  }
  const mints = [...new Set(recs.map(r => r.mint))].slice(0, 100), tok = new Map();
  if (mints.length) { const j = await get(`${JUP}/search?query=${mints.join(',')}`, {}, 20000).catch(() => []); for (const t of (Array.isArray(j) ? j : [])) if (clean(t)) tok.set(t.id, slim(t)); }
  const seen = new Set(), rows = [], pending = new Map();
  for (const r of recs.sort((a, b) => (a.time || 0) - (b.time || 0))) { // the first valid record for a coin wins
    if (seen.has(r.mint) || !r.anonOk) continue;
    const t = tok.get(r.mint) || null;
    if (t && t.dev && t.dev === r.payer) { seen.add(r.mint); pending.delete(r.mint); rows.push({ ...r, token: t, ok: true }); }
    else if (!t && !pending.has(r.mint)) pending.set(r.mint, { ...r, token: null, ok: false, pending: true }); // not indexed by Jupiter yet
  }
  const v = { t: Date.now(), tag: TAG, rows: [...rows, ...pending.values()].sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, 60) };
  cache.set('launches', { t: Date.now(), v }); return v;
}

// the fields the page shows, nothing else
const n = v => (typeof v === 'number' && isFinite(v) ? v : null);
function slim(t) {
  const a = t.audit || {}, s1 = t.stats1h || {}, s5 = t.stats5m || {};
  return {
    id: t.id, name: String(t.name || '').slice(0, 40), symbol: String(t.symbol || '').slice(0, 14), icon: /^https:\/\//.test(t.icon || '') ? t.icon : null,
    dev: isB58(t.dev) ? t.dev : null, lp: t.launchpad || null, mcap: n(t.mcap), liq: n(t.liquidity), holders: n(t.holderCount), price: n(t.usdPrice),
    org: n(t.organicScore), created: t.createdAt || (t.firstPool && t.firstPool.createdAt) || null,
    devMints: n(a.devMints), devMig: n(a.devMigrations), devBal: n(a.devBalancePercentage),
    mintOff: a.mintAuthorityDisabled ?? null, freezeOff: a.freezeAuthorityDisabled ?? null,
    ch5m: n(s5.priceChange), ch1h: n(s1.priceChange), vol1h: (n(s1.buyVolume) || 0) + (n(s1.sellVolume) || 0), traders1h: n(s1.numTraders),
  };
}
const BAD = /n[i1]gg|f[a@]gg?ot|retard|\brape|hitler|nazi|kike|chink|tranny/i;
const clean = t => !BAD.test(String(t.name || '') + ' ' + String(t.symbol || ''));
const MEME = new Set(['pump.fun', 'raydium-launchlab', 'met-dbc', 'bags.fun', 'letsbonk.fun', 'moonshot', 'believe', 'boop.fun', 'heaven']);

// base58 for 32-byte keys found in pump.fun create events
function b58(buf) {
  let x = 0n; for (const b of buf) x = (x << 8n) | BigInt(b);
  let s = ''; while (x > 0n) { s = B58[Number(x % 58n)] + s; x /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}
const DISC = [27, 114, 169, 77, 222, 235, 99, 118]; // pump.fun CreateEvent
function parseCreate(buf) {
  for (let i = 0; i < 8; i++) if (buf[i] !== DISC[i]) return null;
  let o = 8;
  const str = () => { const len = buf.readUInt32LE(o); o += 4; if (len > 400) throw new Error('bad'); const v = buf.subarray(o, o + len).toString('utf8'); o += len; return v; };
  const pk = () => { const v = b58(buf.subarray(o, o + 32)); o += 32; return v; };
  const name = str(), symbol = str(); str(); const mint = pk(); pk(); const user = pk(); const creator = pk();
  const ts = o + 8 <= buf.length ? Number(buf.readBigInt64LE(o)) : null;
  return { name, symbol, mint, user, creator, ts };
}
async function devScan(w) {
  const sig = await rpc({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [w, { limit: 90 }] });
  const sigs = (sig.result || []).filter(s => !s.err).map(s => s.signature);
  const found = new Map();
  for (let i = 0; i < sigs.length; i += 30) {
    const batch = sigs.slice(i, i + 30).map((s, k) => ({ jsonrpc: '2.0', id: k, method: 'getTransaction', params: [s, { encoding: 'json', maxSupportedTransactionVersion: 0 }] }));
    const out = await rpc(batch).catch(() => []);
    for (const r of Array.isArray(out) ? out : []) {
      for (const line of (r.result && r.result.meta && r.result.meta.logMessages) || []) {
        if (!line.startsWith('Program data: ')) continue;
        try { const ev = parseCreate(Buffer.from(line.slice(14), 'base64')); if (ev && (ev.creator === w || ev.user === w) && !found.has(ev.mint)) found.set(ev.mint, ev); } catch { }
      }
    }
  }
  const coins = [...found.values()];
  let tokens = [];
  if (coins.length) {
    const list = await get(`${JUP}/search?query=${coins.slice(0, 60).map(c => c.mint).join(',')}`, {}, 30000).catch(() => []);
    tokens = (Array.isArray(list) ? list : []).map(slim);
  }
  const byId = new Map(tokens.map(t => [t.id, t]));
  const rows = coins.map(c => ({ ...c, ...(byId.get(c.mint) || {}), id: c.mint, name: (byId.get(c.mint) || {}).name || c.name, symbol: (byId.get(c.mint) || {}).symbol || c.symbol }));
  const ref = tokens.find(t => t.devMints != null);
  return { wallet: w, scanned: sigs.length, coins: rows, devMints: ref ? ref.devMints : null, devMig: ref ? ref.devMig : null };
}


// ---------- the money trail: who first funded a wallet, and who else that funder paid
const keysOf = tx => { const m = tx.transaction.message, l = (tx.meta && tx.meta.loadedAddresses) || {}; return [...(m.accountKeys || []).map(k => typeof k === 'string' ? k : k.pubkey), ...(l.writable || []), ...(l.readonly || [])]; };
const deltas = tx => { const pre = tx.meta.preBalances || [], post = tx.meta.postBalances || []; return post.map((v, i) => (v - (pre[i] || 0)) / 1e9); };
async function oldest(w, pages = 4) {
  let before, last = null, count = 0, capped = false;
  for (let p = 0; p < pages; p++) {
    const r = await rpc({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [w, { limit: 1000, ...(before ? { before } : {}) }] });
    const a = r.result || []; count += a.length; if (a.length) { last = a[a.length - 1]; before = last.signature; }
    if (a.length < 1000) { capped = false; break; } capped = true;
  }
  return { last, count, capped };
}
async function trace(w) {
  const o = await oldest(w);
  if (!o.last) return { wallet: w, scanned: 0, firstSeen: null, funder: null, siblings: [], siblingCount: 0 };
  const t = await rpc({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [o.last.signature, { encoding: 'json', maxSupportedTransactionVersion: 0 }] });
  const tx = t.result; let funder = null, sol = null;
  if (tx && tx.meta) {
    const k = keysOf(tx), d = deltas(tx), wi = k.indexOf(w);
    sol = wi >= 0 ? d[wi] : null;
    if (k[0] && k[0] !== w) funder = k[0];
    else { let mi = -1; d.forEach((v, i) => { if (k[i] !== w && (mi < 0 || v < d[mi])) mi = i; }); if (mi >= 0 && d[mi] < 0) funder = k[mi]; }
  }
  const out = { wallet: w, scanned: o.count, capped: o.capped, firstSeen: o.last.blockTime || null, firstSig: o.last.signature, funder, fundedSOL: sol, siblings: [], siblingCount: 0, funderScanned: 0 };
  if (!funder) return out;
  const fs = await rpc({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [funder, { limit: 60 }] });
  const sigs = (fs.result || []).filter(x => !x.err).map(x => x.signature); out.funderScanned = sigs.length;
  const seen = new Map();
  for (let i = 0; i < sigs.length; i += 30) {
    const batch = sigs.slice(i, i + 30).map((s, j) => ({ jsonrpc: '2.0', id: j, method: 'getTransaction', params: [s, { encoding: 'json', maxSupportedTransactionVersion: 0 }] }));
    const res = await rpc(batch).catch(() => []);
    for (const r of Array.isArray(res) ? res : []) {
      const x = r.result; if (!x || !x.meta || x.meta.err) continue;
      const k = keysOf(x), d = deltas(x); if (k[0] !== funder) continue;
      k.forEach((a, i) => { if (a !== funder && d[i] > 0.005 && isB58(a) && !seen.has(a)) seen.set(a, { wallet: a, sol: +d[i].toFixed(4), t: x.blockTime || null }); });
    }
  }
  seen.delete(w);
  out.siblings = [...seen.values()].slice(0, 24); out.siblingCount = seen.size;
  return out;
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  const a = String(req.query.a || '');
  try {
    if (a === 'recent') {
      const j = await get(`${JUP}/recent`, {}, 3000);
      return res.status(200).json({ t: Date.now(), rows: (Array.isArray(j) ? j : []).filter(clean).map(slim) });
    }
    if (a === 'chain') {
      const [sl, ep, pf] = await Promise.all([
        get(RPCS[0], { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSlot', params: [{ commitment: 'confirmed' }] }) }, 2500).catch(() => rpc({ jsonrpc: '2.0', id: 1, method: 'getSlot' })),
        get(RPCS[0], { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getEpochInfo' }) }, 15000).catch(() => rpc({ jsonrpc: '2.0', id: 1, method: 'getEpochInfo' })),
        get(RPCS[0], { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getRecentPerformanceSamples', params: [4] }) }, 30000).catch(() => rpc({ jsonrpc: '2.0', id: 1, method: 'getRecentPerformanceSamples', params: [4] })),
      ]);
      const S = (pf && pf.result) || [], secs = S.reduce((a, x) => a + (x.samplePeriodSecs || 0), 0), slots = S.reduce((a, x) => a + (x.numSlots || 0), 0);
      const tps = secs ? S.reduce((a, x) => a + (x.numTransactions || 0), 0) / secs : null;
      const user = secs && S.every(x => x.numNonVoteTransactions != null) ? S.reduce((a, x) => a + x.numNonVoteTransactions, 0) / secs : null;
      const e = (ep && ep.result) || {};
      return res.status(200).json({ t: Date.now(), slot: (sl && sl.result) ?? null, epoch: e.epoch ?? null, slotIndex: e.slotIndex ?? null, slotsInEpoch: e.slotsInEpoch ?? null, tps, userTps: user, slotMs: slots ? secs * 1000 / slots : null });
    }
    if (a === 'caps') return res.status(200).json({ blob: blobOn(), tag: TAG });
    if (a === 'bal') {
      const w = String(req.query.w || ''); if (!isB58(w)) return res.status(400).json({ error: 'That is not a Solana address.' });
      const j = await rpc({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [w, { commitment: 'confirmed' }] });
      return res.status(200).json({ sol: j && j.result ? j.result.value / 1e9 : null });
    }
    if (a === 'bh') {
      const j = await rpc({ jsonrpc: '2.0', id: 1, method: 'getLatestBlockhash', params: [{ commitment: 'confirmed' }] });
      const v = j && j.result && j.result.value; if (!v) return res.status(502).json({ error: 'Solana did not answer.' });
      return res.status(200).json({ blockhash: v.blockhash, height: v.lastValidBlockHeight });
    }
    if (a === 'meta') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
      if (!blobOn()) return res.status(503).json({ error: 'Image storage is not connected on this site yet, so launches are paused.' });
      const b = bodyOf(req), name = String(b.name || '').trim().slice(0, 32), symbol = String(b.symbol || '').trim().replace(/^\$+/, '').slice(0, 10);
      if (!name || !symbol) return res.status(400).json({ error: 'A name and a ticker are needed.' });
      if (!clean({ name, symbol })) return res.status(400).json({ error: 'That name is not allowed here.' });
      const im = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.image || ''));
      if (!im) return res.status(400).json({ error: 'Add a PNG, JPG, GIF or WebP image.' });
      const buf = Buffer.from(im[2], 'base64');
      if (buf.length > 2 * 1024 * 1024) return res.status(413).json({ error: 'The image is over 2 MB.' });
      if (!sniff(buf, im[1])) return res.status(400).json({ error: 'That file is not the image type it claims to be.' });
      let twitter, telegram, website;
      try { twitter = link(b.twitter, ['x.com', 'twitter.com']); telegram = link(b.telegram, ['t.me', 'telegram.me']); website = link(b.website); } catch (e) { return res.status(400).json({ error: e.message }); }
      const slug = symbol.toLowerCase().replace(/[^a-z0-9]/g, '') || 'coin';
      const image = await blobPut(`coins/${slug}.${IMG[im[1]]}`, buf, im[1]);
      const meta = { name, symbol, description: String(b.description || '').trim().slice(0, 500), image, showName: true, createdOn: 'https://' + String(req.headers.host || '').slice(0, 80) };
      if (twitter) meta.twitter = twitter; if (telegram) meta.telegram = telegram; if (website) meta.website = website;
      const uri = await blobPut(`coins/${slug}.json`, JSON.stringify(meta), 'application/json');
      return res.status(200).json({ uri, image });
    }
    if (a === 'create') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
      const b = bodyOf(req), name = String(b.name || '').trim().slice(0, 32), symbol = String(b.symbol || '').trim().replace(/^\$+/, '').slice(0, 10), uri = String(b.uri || ''), amount = Number(b.amount || 0);
      if (!isB58(b.publicKey) || !isB58(b.mint)) return res.status(400).json({ error: 'Connect a wallet first.' });
      if (!name || !symbol || !clean({ name, symbol })) return res.status(400).json({ error: 'Check the name and ticker.' });
      if (!/^https:\/\/[^\s]{8,190}$/.test(uri) && !(globalThis.__socialPut && /^http:\/\/localhost/.test(uri))) return res.status(400).json({ error: 'The coin details were not stored.' });
      if (!(amount >= 0 && amount <= 50)) return res.status(400).json({ error: 'The first buy must be between 0 and 50 SOL.' });
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 15000);
      try {
        const r = await fetch(PUMPPORTAL, { method: 'POST', signal: ac.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ publicKey: b.publicKey, action: 'create', tokenMetadata: { name, symbol, uri }, mint: b.mint, denominatedInSol: 'true', amount, slippage: 10, priorityFee: 0.0005, pool: 'pump' }) });
        if (!r.ok) { const t = (await r.text().catch(() => '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140); return res.status(502).json({ error: `PumpPortal could not build it (${r.status})${t ? ': ' + t : ''}` }); }
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 120 || buf.length > 1232) return res.status(502).json({ error: 'PumpPortal sent back something that is not a transaction.' });
        return res.status(200).json({ tx: buf.toString('base64') });
      } finally { clearTimeout(tm); }
    }
    if (a === 'send') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'POST only.' });
      const tx = String(bodyOf(req).tx || '');
      if (!/^[A-Za-z0-9+/=]{100,1700}$/.test(tx)) return res.status(400).json({ error: 'That is not a signed transaction.' });
      const j = await rpc({ jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: [tx, { encoding: 'base64', skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 4 }] });
      if (!j || j.error) return res.status(400).json({ error: rpcErr(j && j.error) });
      return res.status(200).json({ sig: j.result });
    }
    if (a === 'sig') {
      const sg = String(req.query.s || ''); if (!/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(sg)) return res.status(400).json({ error: 'Bad signature.' });
      const j = await rpc({ jsonrpc: '2.0', id: 1, method: 'getSignatureStatuses', params: [[sg], { searchTransactionHistory: false }] });
      const v = j && j.result && j.result.value && j.result.value[0];
      return res.status(200).json({ status: !v ? 'pending' : v.err ? 'failed' : (v.confirmationStatus || 'processed'), err: v && v.err ? JSON.stringify(v.err).slice(0, 160) : null });
    }
    if (a === 'pairs') {
      const hit = cache.get('pairs'); if (hit && Date.now() - hit.t < 120000) return res.status(200).json(hit.v);
      // xStocks mints from Backed; each one is checked against Jupiter's symbol before it is used
      const P = [['SOL', 'So11111111111111111111111111111111111111112'], ['SPYx', 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W'], ['NVDAx', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'], ['TSLAx', 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'], ['HOODx', 'XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg'], ['MSTRx', 'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ'], ['AAPLx', 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp'], ['QQQx', 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ']];
      const row = (sym, c) => c ? { symbol: sym, mint: c.id, price: n(c.usdPrice), change: n(c.stats24h && c.stats24h.priceChange), icon: /^https:\/\//.test(c.icon || '') ? c.icon : null } : { symbol: sym };
      const byId = new Map();
      try { const j = await get(`${JUP}/search?query=${P.map(x => x[1]).join(',')}`, {}, 120000); for (const t of (Array.isArray(j) ? j : [])) byId.set(t.id, t); } catch { }
      const rows = await Promise.all(P.map(async ([sym, mint]) => {
        const c = byId.get(mint); if (c && String(c.symbol || '').toLowerCase() === sym.toLowerCase()) return row(sym, c);
        try { const j = await get(`${JUP}/search?query=${encodeURIComponent(sym)}`, {}, 120000); return row(sym, (Array.isArray(j) ? j : []).filter(t => String(t.symbol || '').toLowerCase() === sym.toLowerCase()).sort((x, y) => (+!!y.isVerified - +!!x.isVerified) || ((y.liquidity || 0) - (x.liquidity || 0)))[0]); } catch { return { symbol: sym }; }
      }));
      const v = { t: Date.now(), rows }; cache.set('pairs', { t: Date.now(), v }); return res.status(200).json(v);
    }
    if (a === 'launches') return res.status(200).json(await launches(!!req.query.f));
    if (a === 'perf') {
      const r = await get(RPCS[0], { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getRecentPerformanceSamples', params: [60] }) }, 30000).catch(() => rpc({ jsonrpc: '2.0', id: 1, method: 'getRecentPerformanceSamples', params: [60] }));
      const S = (r && r.result) || [], now = Date.now();
      const pts = S.map((x, i) => ({ t: now - i * (x.samplePeriodSecs || 60) * 1000, tps: x.samplePeriodSecs ? x.numTransactions / x.samplePeriodSecs : null, user: x.samplePeriodSecs && x.numNonVoteTransactions != null ? x.numNonVoteTransactions / x.samplePeriodSecs : null, slotMs: x.numSlots ? x.samplePeriodSecs * 1000 / x.numSlots : null })).reverse();
      return res.status(200).json({ t: now, pts });
    }
    if (a === 'wallet') {
      const w = String(req.query.w || '').trim();
      if (!isB58(w)) return res.status(400).json({ error: 'That is not a Solana address.' });
      const TOK = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', T22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
      const [bal, t1, t2, sg] = await Promise.all([
        rpc({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [w] }),
        rpc({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [w, { programId: TOK }, { encoding: 'jsonParsed' }] }).catch(() => ({})),
        rpc({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [w, { programId: T22 }, { encoding: 'jsonParsed' }] }).catch(() => ({})),
        rpc({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [w, { limit: 1000 }] }).catch(() => ({})),
      ]);
      const acc = [...(((t1 || {}).result || {}).value || []), ...(((t2 || {}).result || {}).value || [])];
      const held = acc.map(a => a.account && a.account.data && a.account.data.parsed && a.account.data.parsed.info).filter(i => i && +(i.tokenAmount || {}).uiAmount > 0);
      const sigs = (sg || {}).result || [], times = sigs.map(x => x.blockTime).filter(Boolean);
      const days = new Set(times.map(t => Math.floor(t / 86400))).size;
      return res.status(200).json({ t: Date.now(), wallet: w, sol: bal && bal.result ? bal.result.value / 1e9 : null, tokens: held.length, tokenAccounts: acc.length, txs: sigs.length, txCapped: sigs.length >= 1000, activeDays: days, lastActive: times[0] || null });
    }
    if (a === 'trending') {
      const j = await get(`${JUP}/toptrending/1h?limit=100`, {}, 20000);
      return res.status(200).json({ t: Date.now(), rows: (Array.isArray(j) ? j : []).filter(t => MEME.has(t.launchpad) && clean(t)).map(slim).slice(0, 40) });
    }
    if (a === 'search') {
      const q = String(req.query.q || '').trim().slice(0, 64);
      if (!q) return res.status(400).json({ error: 'Type a coin name, ticker or address.' });
      const j = await get(`${JUP}/search?query=${encodeURIComponent(q)}`, {}, 15000);
      return res.status(200).json({ t: Date.now(), rows: (Array.isArray(j) ? j : []).filter(clean).map(slim).slice(0, 8) });
    }
    if (a === 'dev') {
      const w = String(req.query.w || '').trim();
      if (!isB58(w)) return res.status(400).json({ error: 'That is not a Solana address.' });
      return res.status(200).json({ t: Date.now(), ...(await devScan(w)) });
    }
    if (a === 'trace') {
      const w = String(req.query.w || '').trim();
      if (!isB58(w)) return res.status(400).json({ error: 'That is not a Solana address.' });
      return res.status(200).json({ t: Date.now(), ...(await trace(w)) });
    }
    if (a === 'same') {
      const w1 = String(req.query.w1 || '').trim(), w2 = String(req.query.w2 || '').trim();
      if (!isB58(w1) || !isB58(w2)) return res.status(400).json({ error: 'Paste two Solana wallet addresses.' });
      if (w1 === w2) return res.status(400).json({ error: 'Those are the same address.' });
      const [A, Bt] = await Promise.all([trace(w1), trace(w2)]);
      const ev = [];
      if (A.funder && A.funder === Bt.funder) ev.push({ kind: 'funder', text: 'Both wallets were first funded by the same wallet.', who: A.funder });
      if (A.funder === w2) ev.push({ kind: 'direct', text: 'The second wallet sent the first one its first SOL.', who: w2 });
      if (Bt.funder === w1) ev.push({ kind: 'direct', text: 'The first wallet sent the second one its first SOL.', who: w1 });
      if (A.siblings.some(x => x.wallet === w2)) ev.push({ kind: 'sibling', text: "The first wallet's funder also paid the second wallet.", who: A.funder });
      if (Bt.siblings.some(x => x.wallet === w1)) ev.push({ kind: 'sibling', text: "The second wallet's funder also paid the first wallet.", who: Bt.funder });
      return res.status(200).json({ t: Date.now(), a: A, b: Bt, linked: ev.length > 0, evidence: ev });
    }
    return res.status(404).json({ error: 'Unknown request.' });
  } catch (e) {
    return res.status(502).json({ error: `The data source did not answer (${String(e.message || e).slice(0, 80)}). Try again in a moment.` });
  }
}
