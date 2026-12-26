// SOCIAL: the live board, dev lookups, money trails, the blind-signature mint, and all the motion.
import * as B from './blind.js';
import * as WL from './wallet.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)').matches;
const isB58 = s => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const int = v => v == null ? '—' : Math.round(v).toLocaleString('en-US');
const usd = v => v == null || v === 0 ? '—' : v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + v.toFixed(0);
const pct = v => v == null ? '—' : (v < 1 && v > 0 ? v.toFixed(2) : v.toFixed(1)) + '%';
const short = s => s ? s.slice(0, 4) + '…' + s.slice(-4) : '—';
const ago = sec => { if (sec == null) return '—'; const s = Math.max(0, sec); return s < 60 ? Math.round(s) + 's' : s < 3600 ? Math.round(s / 60) + 'm' : s < 86400 ? Math.round(s / 3600) + 'h' : Math.round(s / 86400) + 'd'; };
const age = iso => iso ? ago((Date.now() - Date.parse(iso)) / 1000) : '—';
const kind = m => m == null ? null : m <= 1 ? 'first' : m < 100 ? 'repeat' : 'serial';
const tag = m => { const k = kind(m); return k ? `<span class="tag ${k}">${int(m)}</span>` : '<span class="nokey">—</span>'; };
const sym = t => String(t.symbol || '').replace(/^\$+/, '');
const say = t => { $('#sr').textContent = t; };
async function apiPost(a, body) { const r = await fetch('/api/s?a=' + a, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The relay did not answer.'); return j; }
async function api(q) { const r = await fetch('/api/s?' + new URLSearchParams(q)); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The data source did not answer.'); return j; }
// token icons: no inline handlers (the CSP blocks them); a failed icon becomes initials and is not retried
const badIcon = new Set();
const icon = t => { const ini = esc(sym(t).slice(0, 2) || (t.name || '').slice(0, 2)); return t.icon && !badIcon.has(t.icon) ? `<img src="${esc(t.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ph="${ini}">` : `<span class="ph">${ini}</span>`; };
addEventListener('error', e => { const el = e.target; if (!(el instanceof HTMLImageElement) || !el.hasAttribute('data-ph')) return; badIcon.add(el.getAttribute('src')); if (!el.dataset.ph) { el.remove(); return; } const s = document.createElement('span'); s.className = 'ph'; s.textContent = el.dataset.ph; el.replaceWith(s); }, true);

// ---------- motion helpers
function tween(el, to, fmt, d = 1000) {
  if (to == null) { el.textContent = '—'; return; }
  const from = el._v ?? 0; el._v = to; if (still) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), id = (el._tw = (el._tw || 0) + 1);
  const step = now => { if (el._tw !== id) return; const k = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step); setTimeout(() => { if (el._tw === id) el.textContent = fmt(to); }, d + 150);
}
const GLYPH = '0123456789abcdef';
function decode(el, text, ms = 650) {
  text = String(text); if (still) { el.textContent = text; return; }
  const t0 = performance.now(), n = text.length, id = (el._dk = (el._dk || 0) + 1);
  const step = now => { if (el._dk !== id) return; const k = Math.min(1, (now - t0) / ms), f = Math.floor(k * n); let s = text.slice(0, f); for (let i = f; i < n; i++) s += /[\s·…:]/.test(text[i]) ? text[i] : GLYPH[(Math.random() * 16) | 0]; el.textContent = s; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ---------- live data
let recent = [], trending = [], tab = 'recent', filt = 'all', seen = new Set(), firstLoad = true;
const sess = new Map(); const t0Sess = Date.now(); const ticks = [];
async function loadRecent() {
  try {
    const j = await api({ a: 'recent' }); recent = j.rows || [];
    let fresh = 0; for (const t of recent) { const old = sess.get(t.id); if (old) { sess.set(t.id, { ...old, ...t }); continue; } sess.set(t.id, { ...t, seenAt: Date.now() }); if (!firstLoad && fresh < 4) { const k = kind(t.devMints) || 'key'; setTimeout(() => bgfx.ripple(k), fresh * 700); fresh++; } }
    const ts = recent.map(t => Date.parse(t.created)).filter(isFinite), spanM = ts.length > 1 ? (Math.max(...ts) - Math.min(...ts)) / 60000 : 0;
    const km = recent.filter(t => t.devMints != null);
    if (spanM > 0) ticks.push({ t: Date.now(), rate: (ts.length - 1) / spanM, ser: km.length ? km.filter(t => t.devMints >= 100).length / km.length : 0 }); if (ticks.length > 90) ticks.shift();
    $('#boardState').textContent = 'live'; $('#boardState').classList.add('ok');
    bars(); tapeFill(); serial(); if (tab === 'recent') board(); firstLoad = false;
  } catch (e) { $('#boardState').textContent = 'reconnecting'; $('#boardState').classList.remove('ok'); if (!recent.length) $('#rows').innerHTML = `<div class="empty">${esc(e.message)} Retrying.</div>`; }
}
async function loadTrending() { try { const j = await api({ a: 'trending' }); trending = j.rows || []; if (tab === 'trending') board(); } catch (e) { if (tab === 'trending') $('#rows').innerHTML = `<div class="empty">${esc(e.message)}</div>`; } }
function bars() {
  const m = recent.map(t => t.devMints).filter(v => v != null); if (!m.length) return;
  const B5 = [v => v <= 1, v => v >= 2 && v <= 9, v => v >= 10 && v <= 99, v => v >= 100 && v <= 999, v => v >= 1000];
  const dn = $('#distN'); if (dn) dn.textContent = `newest ${m.length} launches`;
  $$('#bars .bar').forEach((b, i) => { const s = m.filter(B5[i]).length / m.length * 100; b.querySelector('em').textContent = Math.round(s) + '%'; b.dataset.w = s; if (b.dataset.vis) b.querySelector('u').style.width = Math.max(1.5, s) + '%'; });
}
function tapeFill() {
  const items = recent.filter(t => t.devMints != null).slice(0, 18).map(t => `<span><b>$${esc(sym(t))}</b> · dev wallet <i>${int(t.devMints)} coins</i> · ${int(t.devMig)} migrated</span>`).join('');
  if (items) $('#tape').innerHTML = items + items;
}
let ti = 0;
function toastTick() {
  const pool = recent.filter(t => t.devMints != null); if (!pool.length) return;
  const t = pool[ti++ % pool.length], el = $('#toastTxt');
  const txt = `<b style="font:inherit;display:inline;color:var(--ink);letter-spacing:0;text-transform:none">$${esc(sym(t))}</b> · dev wallet has minted ${int(t.devMints)} coin${t.devMints === 1 ? '' : 's'}`;
  el.classList.add('out'); setTimeout(() => { el.innerHTML = txt; el.classList.remove('out'); }, 350);
}

// ---------- hero orbit: the newest coins circle the mark
let chips = [], orbitOn = true;
function orbitFill() {
  const box = $('#orbit'); if (!box) return;
  const pick = recent.filter(t => t.devMints != null).slice(0, touch ? 4 : 6);
  if (!pick.length) return;
  box.innerHTML = pick.map((t, i) => `<div class="chip ${kind(t.devMints) || ''}" data-id="${esc(t.id)}"><i>${esc(sym(t).slice(0, 2))}</i>$${esc(sym(t).slice(0, 8))} <em>${int(t.devMints)} coins</em></div>`).join('');
  chips = $$('.chip', box).map((el, i, a) => ({ el, a: (i / a.length) * Math.PI * 2 }));
  chips.forEach(c => c.el.addEventListener('click', () => openToken(c.el.dataset.id)));
}
function orbitLoop() {
  const box = $('#orbit'), hr = $('.hero-r'); if (!box || still) return;
  new IntersectionObserver(es => { orbitOn = es[0].isIntersecting; }).observe(hr);
  let last = performance.now();
  const step = now => {
    const dt = Math.min(50, now - last) / 1000; last = now;
    if (orbitOn && !document.hidden && chips.length) {
      const W = box.clientWidth, H = box.clientHeight, cw = Math.max(...chips.map(c => c.el.offsetWidth)), cx = W / 2, cy = H * .48, rx = Math.max(60, Math.min(W / 2 - cw / 2 - 6, 330)), ry = Math.min(H * .43, 230);
      for (const c of chips) {
        c.a += dt * .22; const x = cx + Math.cos(c.a) * rx, y = cy + Math.sin(c.a) * ry, z = (Math.sin(c.a) + 1) / 2;
        c.el.style.transform = `translate3d(${(x - c.el.offsetWidth / 2).toFixed(1)}px,${(y - c.el.offsetHeight / 2).toFixed(1)}px,0) scale(${(.82 + z * .28).toFixed(3)})`;
        c.el.style.opacity = (.35 + z * .65).toFixed(2); c.el.style.zIndex = z > .55 ? 4 : 1;
      }
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}


// ---------- live Solana in the hero, and an anon ID made in this browser
let chainBase = null;
async function loadChain() {
  try {
    const j = await api({ a: 'chain' }); if (j.slot == null) throw new Error('no slot');
    chainBase = { slot: j.slot, at: performance.now(), ms: j.slotMs && j.slotMs > 200 && j.slotMs < 900 ? j.slotMs : 400 };
    if (j.tps != null) tween($('#tpsN'), j.tps, int, 800); const one = j.userTps == null || (j.tps && Math.abs(j.userTps - j.tps) <= Math.max(1, j.tps * .005)); $('#utpsN').parentElement.hidden = one; if (!one) tween($('#utpsN'), j.userTps, int, 800);
    if (j.slotIndex != null && j.slotsInEpoch) { const k = j.slotIndex / j.slotsInEpoch; $('#epBar').style.width = (k * 100).toFixed(1) + '%'; const left = (j.slotsInEpoch - j.slotIndex) * chainBase.ms / 1000; $('#epTxt').textContent = `epoch ${int(j.epoch)} · ${Math.round(k * 100)}% · ${left > 86400 ? Math.floor(left / 86400) + 'd ' : ''}${Math.floor(left % 86400 / 3600)}h left`; }
  } catch (e) { if (!chainBase) $('#slotN').textContent = 'reconnecting'; }
}
function slotLoop() {
  const el = $('#slotN'); let shown = 0;
  const step = () => {
    if (chainBase && !document.hidden) { const n = chainBase.slot + Math.min(40, Math.floor((performance.now() - chainBase.at) / chainBase.ms)); if (n !== shown) { shown = n; el.textContent = n.toLocaleString('en-US'); const k2 = $('#kSlot'); if (k2) k2.textContent = el.textContent; if (!still) { el.classList.add('tick'); setTimeout(() => el.classList.remove('tick'), 160); } } }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
let myId = null;
async function anonId(fresh) {
  let kp = null;
  if (!fresh) { try { const sk = localStorage.getItem('social:id'); if (sk) kp = nacl.sign.keyPair.fromSecretKey(new Uint8Array(sk.match(/../g).map(x => parseInt(x, 16)))); } catch { } }
  if (!kp) { kp = nacl.sign.keyPair(); try { localStorage.setItem('social:id', B.hex(kp.secretKey)); } catch { } }
  myId = kp; const pk = B.hex(kp.publicKey);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', kp.publicKey));
  const hue = h[0] / 255, cA = `hsl(${190 + hue * 80},90%,55%)`, cB = `hsl(${250 + hue * 40},85%,62%)`;
  let r = ''; let i = 0;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) { const on = h[1 + y * 3 + x] > 110; if (on) { const c = (x + y) % 2 ? cA : cB; r += `<rect x="${x}" y="${y}" width="1" height="1" rx=".18" fill="${c}" style="animation-delay:${i * 30}ms"/>`; if (x < 2) r += `<rect x="${4 - x}" y="${y}" width="1" height="1" rx=".18" fill="${c}" style="animation-delay:${i * 30}ms"/>`; i++; } }
  $('#ident').innerHTML = r; decode($('#idKey'), pk.slice(0, 6) + '…' + pk.slice(-6), 600);
}

// ---------- the reset scene: three wallets, then one key
function resetScene() {
  const sec = $('#reset'); if (!sec) return;
  const cards = $$('.wcard', sec), kn = $('#knode'), cap = $('#resetCap'), bar = $('#resetBar'), paths = ['#lA', '#lB', '#lC'].map(s => $(s));
  paths.forEach(p => p.setAttribute('pathLength', '1'));
  const CAPS = ['A dev launches from wallet A, and dumps.', 'Fresh wallet B. The record starts at zero.', 'Again. Wallet C, clean again.', 'With a SOCIAL key, every wallet answers to one record.'];
  let phase = -1;
  const set = p => {
    const ph = p < .24 ? 0 : p < .48 ? 1 : p < .72 ? 2 : 3;
    if (ph !== phase) { phase = ph; cap.classList.add('swap'); setTimeout(() => { cap.textContent = CAPS[ph]; cap.classList.remove('swap'); }, 220); }
    cards.forEach((c, i) => {
      const shown = p > i * .24 + .02, dumped = p > i * .24 + .14;
      c.classList.toggle('on', shown); c.classList.toggle('dumped', dumped); c.classList.toggle('old', ph < 3 && i < ph); c.classList.toggle('linked', ph === 3);
      c.querySelector('.wrec em').textContent = ph === 3 ? '3 launches' : dumped ? '1 launch' : '0';
      c.querySelector('.wnote').textContent = ph === 3 ? 'same key' : dumped ? 'dumped on holders' : 'clean';
    });
    kn.classList.toggle('on', ph === 3); $('#stage').classList.toggle('linking', ph === 3);
    const k = Math.max(0, Math.min(1, (p - .74) / .18));
    paths.forEach(pa => { pa.style.strokeDashoffset = String(1 - k); });
    $('#kRec').textContent = ph === 3 ? `record: ${Math.max(1, Math.round(k * 3))} launch${Math.round(k * 3) > 1 ? 'es' : ''} · dumped` : 'record: 0 launches';
    bar.style.width = (p * 100).toFixed(1) + '%';
  };
  const tick = () => { const r = sec.getBoundingClientRect(), span = sec.offsetHeight - innerHeight; set(span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 1); };
  if (still) { set(1); return; }
  addEventListener('scroll', tick, { passive: true }); addEventListener('resize', tick); tick();
}

// ---------- board, with rows that slide into place
const feed = () => [...sess.values()].sort((a, b) => (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0)).slice(0, 80);
function board() {
  const q = $('#boardQ').value.trim().toLowerCase();
  let list = (tab === 'recent' ? feed() : trending).slice();
  if (filt !== 'all') list = list.filter(t => kind(t.devMints) === filt);
  if (q) list = list.filter(t => (t.name + ' ' + t.symbol).toLowerCase().includes(q));
  const box = $('#rows');
  if (!list.length) { box.innerHTML = `<div class="empty">${(tab === 'recent' ? feed() : trending).length ? 'Nothing matches that filter right now.' : 'Reading the launchpads…'}</div>`; return; }
  const before = new Map($$('.row', box).map(r => [r.dataset.id, r.getBoundingClientRect().top]));
  box.innerHTML = list.map(t => `<div class="row${!firstLoad && !seen.has(t.id) ? ' fresh' : ''}" data-id="${esc(t.id)}" role="button" tabindex="0">
    <div class="coin">${icon(t)}<span><b>${esc(t.name)}</b><small>$${esc(sym(t))} · ${esc(t.lp || 'launchpad')}</small></span></div>
    <span>${age(t.created)}</span><span>${usd(t.mcap)}</span><span>${int(t.holders)}</span><span>${tag(t.devMints)}</span><span>${int(t.devMig)}</span><span>${t.devBal == null ? '—' : pct(t.devBal)}</span><span class="nokey">no key</span></div>`).join('');
  if (!still && before.size) {
    for (const r of $$('.row', box)) {
      const was = before.get(r.dataset.id); if (was == null) continue;
      const dy = was - r.getBoundingClientRect().top; if (!dy) continue;
      r.style.transform = `translateY(${dy}px)`; r.getBoundingClientRect(); r.classList.add('slide'); r.style.transform = '';
    }
  }
  list.forEach(t => seen.add(t.id));
}
const allTok = () => [...recent, ...trending, ...sess.values()];
function openToken(id) { const t = allTok().find(x => x.id === id); if (!t) return; $('#lookQ').value = t.id; showToken(t); document.getElementById('lookup').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); }
function boardUI() {
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; $$('#tabs button').forEach(x => x.classList.toggle('on', x === b)); if (tab === 'trending' && !trending.length) { $('#rows').innerHTML = '<div class="empty">Reading the trending list…</div>'; loadTrending(); } else board(); });
  $('#chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; filt = b.dataset.f; $$('#chips button').forEach(x => x.classList.toggle('on', x === b)); board(); });
  $('#boardQ').addEventListener('input', board);
  $('#rows').addEventListener('click', e => { const r = e.target.closest('.row'); if (r) openToken(r.dataset.id); });
  $('#rows').addEventListener('keydown', e => { if (e.key === 'Enter') { const r = e.target.closest('.row'); if (r) openToken(r.dataset.id); } });
}

// ---------- serial launchers seen live, and the session chart
function serial() {
  const all = [...sess.values()]; if (!all.length) return;
  const devs = new Map();
  for (const t of all) { if (!t.dev) continue; const d = devs.get(t.dev) || { dev: t.dev, mints: 0, mig: 0, seen: [] }; d.mints = Math.max(d.mints, t.devMints || 0); d.mig = Math.max(d.mig, t.devMig || 0); d.seen.push(t); devs.set(t.dev, d); }
  const top = [...devs.values()].sort((a, b) => b.mints - a.mints).slice(0, 8), max = top[0] ? top[0].mints : 1;
  $('#lb').innerHTML = top.map((d, i) => `<div class="lbr" data-id="${esc(d.seen[0].id)}"><span class="n">${String(i + 1).padStart(2, '0')}</span><div><b>${esc(short(d.dev))}</b><small>latest: $${esc(sym(d.seen[d.seen.length - 1]))}${d.seen.length > 1 ? ` · ${d.seen.length} launches seen live` : ''} · ${int(d.mig)} migrated</small></div><span class="v">${int(d.mints)}</span><div class="bb"><u data-w="${(d.mints / max * 100).toFixed(1)}"></u></div></div>`).join('') || '<div class="empty">No dev data yet.</div>';
  requestAnimationFrame(() => $$('#lb .bb u').forEach(u => { u.style.width = u.dataset.w + '%'; }));
  $$('#lb .lbr').forEach(r => r.addEventListener('click', () => openToken(r.dataset.id)));
  $('#lbN').textContent = `${devs.size} dev wallets seen live`;
  const mins = Math.max(1, (Date.now() - t0Sess) / 60000);
  if ($('#sSeen')) { tween($('#sSeen'), all.length, int, 600); tween($('#sDevs'), devs.size, int, 600); }
  const lastT = ticks[ticks.length - 1]; if ($('#sRate')) tween($('#sRate'), lastT ? lastT.rate : null, v => v.toFixed(1), 600); if ($('#kLaunch') && lastT) tween($('#kLaunch'), lastT.rate, v => v.toFixed(1), 700);
  const known = all.filter(t => t.devMints != null); if ($('#sSer')) tween($('#sSer'), known.length ? known.filter(t => t.devMints >= 100).length / known.length * 100 : null, v => Math.round(v) + '%', 600);
  if ($('#cLine')) chart(); if (bgfx.netAdd) bgfx.netAdd();
}
function chart() {
  const W = 600, H = 220; if (!ticks.length) return;
  const T = ticks.length === 1 ? [ticks[0], { ...ticks[0], t: ticks[0].t + 1 }] : ticks;
  const t0 = T[0].t, t1 = T[T.length - 1].t, mx = Math.max(10, ...T.map(x => x.rate)) * 1.15;
  const X = t => (t - t0) / Math.max(1, t1 - t0) * W, Y = v => H - 12 - v / mx * (H - 30), Ys = v => H - 12 - v * (H - 30);
  const smooth = p => p.map((q, i) => { if (!i) return `M${q[0].toFixed(1)} ${q[1].toFixed(1)}`; const a = p[i - 1], cx = (a[0] + q[0]) / 2; return `C${cx.toFixed(1)} ${a[1].toFixed(1)} ${cx.toFixed(1)} ${q[1].toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`; }).join(' ');
  const line = smooth(T.map(x => [X(x.t), Y(x.rate)])); $('#cLine').setAttribute('d', line); $('#cArea').setAttribute('d', line + ` L${W} ${H} L0 ${H} Z`);
  $('#cSer').setAttribute('d', smooth(T.map(x => [X(x.t), Ys(x.ser)])));
  if (!$('#chartGrid').children.length) $('#chartGrid').innerHTML = [0, 1, 2, 3].map(i => `<line x1="0" x2="${W}" y1="${12 + i * (H - 30) / 3}" y2="${12 + i * (H - 30) / 3}"/>`).join('');
}
// ---------- lookup, record card, money trail
const out = () => $('#lookOut');
function showToken(t) {
  const k = kind(t.devMints), rate = t.devMints ? (t.devMig || 0) / t.devMints * 100 : null;
  out().innerHTML = `<div class="card rec">
    <div class="rec-h">${icon(t).replace('loading="lazy"', '')}<div><b>${esc(t.name)} <span style="color:var(--ink3);font-weight:500">$${esc(sym(t))}</span></b><small>dev wallet ${esc(short(t.dev))} · ${esc(t.lp || 'launchpad')} · first pool ${age(t.created)} ago</small></div>${k ? `<span class="tag ${k}" style="margin-left:auto">${k === 'first' ? 'First launch' : k === 'repeat' ? 'Repeat dev' : 'Serial launcher'}</span>` : ''}</div>
    <div class="rec-grid">
      <div><b class="tw" data-v="${t.devMints ?? ''}">—</b><span>coins this dev wallet has minted</span></div>
      <div><b class="tw" data-v="${t.devMig ?? ''}">—</b><span>of them migrated to a pool</span></div>
      <div><b>${rate == null ? '—' : pct(rate)}</b><span>migration rate</span></div>
      <div><b>${t.devBal == null ? '—' : pct(t.devBal)}</b><span>of this coin the dev still holds</span></div>
      <div><b>${usd(t.mcap)}</b><span>market cap now</span></div>
      <div><b>${int(t.holders)}</b><span>holders</span></div>
      <div><b>${t.org == null ? '—' : Math.round(t.org)}</b><span>organic score, 0 to 100</span></div>
      <div><b>${t.mintOff === true && t.freezeOff === true ? 'off' : t.mintOff == null ? '—' : 'on'}</b><span>mint and freeze authority</span></div>
    </div>
    <div class="dlrow">${t.dev ? `<button class="btn dark" type="button" id="traceBtn">Trace the money</button><button class="btn" type="button" id="scanDev">Scan its latest launches</button>` : ''}<button class="btn" type="button" id="cardBtn">Download record card</button><a class="btn" href="https://pump.fun/coin/${esc(t.id)}" target="_blank" rel="noopener">Open on pump.fun</a></div>
    <div id="traceOut"></div><div id="scanOut"></div></div>`;
  $$('#lookOut .tw').forEach(el => { const v = el.dataset.v; el._v = 0; tween(el, v === '' ? null : +v, int, 1100); });
  if (t.dev) { $('#traceBtn').addEventListener('click', () => traceWallet(t.dev, $('#traceOut'))); $('#scanDev').addEventListener('click', () => scanWallet(t.dev, $('#scanOut'))); }
  $('#cardBtn').addEventListener('click', () => recordCard(t));
  say(`${t.name}: dev wallet has minted ${int(t.devMints)} coins`);
}
async function scanWallet(w, box) {
  box.innerHTML = '<p class="fine">Reading this wallet\'s latest Solana transactions…</p>';
  try {
    const j = await api({ a: 'dev', w }); const rows = j.coins || [];
    box.innerHTML = `<div class="rec-list">${rows.length ? rows.map(c => `<div class="row" data-id="${esc(c.id)}"><div class="coin">${icon(c)}<span><b>${esc(c.name)}</b><small>$${esc(sym(c))}</small></span></div><span>${c.ts ? ago(Date.now() / 1000 - c.ts) + ' ago' : '—'}</span><span>${usd(c.mcap)}</span><span>${int(c.holders)} holders</span></div>`).join('') : '<div class="empty">No pump.fun launches in this wallet\'s latest transactions.</div>'}</div>
      <p class="fine">Scanned the latest ${int(j.scanned)} transactions of ${esc(short(j.wallet))}. ${j.devMints != null ? `Jupiter counts ${int(j.devMints)} coins minted by this wallet in total, ${int(j.devMig)} migrated.` : ''}</p>`;
  } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
function graphSVG(funder, center, others, mark) {
  const W = 760, H = 310, fx = W / 2, fy = 40, sib = others.slice(0, 10), half = Math.ceil(sib.length / 2);
  const pos = (i) => { const left = i < half, k = left ? i : i - half, cnt = left ? half : sib.length - half; const x0 = left ? 40 : fx + 110, x1 = left ? fx - 110 : W - 40; return { x: cnt > 1 ? x0 + (x1 - x0) * k / (cnt - 1) : (x0 + x1) / 2, y: 150 + (k % 2) * 46 }; };
  const nodes = [{ x: fx, y: 246, label: short(center), sub: 'this wallet', hot: true }, ...sib.map((o, i) => ({ ...pos(i), label: short(o.wallet), sub: o.sol != null ? o.sol + ' SOL' : '' }))];
  const curve = q => `M${fx} ${fy + 16} C${fx} ${(fy + q.y) / 2} ${q.x} ${(fy + q.y) / 2} ${q.x} ${q.y - 12}`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Funding graph">
    ${nodes.map(q => `<path class="gl" pathLength="1" d="${curve(q)}" style="${q.hot ? 'stroke:#e0453a;stroke-width:2.4' : ''}"/>`).join('')}
    <g class="gn"><circle cx="${fx}" cy="${fy}" r="16" fill="#0b0b0c"/><text x="${fx + 24}" y="${fy + 2}">${esc(short(funder))}</text><text class="sub" x="${fx + 24}" y="${fy + 16}">${esc(mark)}</text></g>
    ${nodes.map((q, i) => `<g class="gn" style="transition-delay:${200 + i * 60}ms"><circle cx="${q.x}" cy="${q.y}" r="${q.hot ? 12 : 8}" fill="${q.hot ? '#e0453a' : '#3A7BFA'}"/><text x="${q.x}" y="${q.y + 26}" text-anchor="middle">${esc(q.label)}</text><text class="sub" x="${q.x}" y="${q.y + 39}" text-anchor="middle">${esc(q.sub)}</text></g>`).join('')}
  </svg>`;
}
async function traceWallet(w, box) {
  box.innerHTML = '<p class="fine">Walking this wallet back to its first SOL…</p>';
  try {
    const j = await api({ a: 'trace', w });
    if (!j.funder) { box.innerHTML = `<p class="fine">Could not find a first funding for ${esc(short(w))} in its ${int(j.scanned)} transactions read.</p>`; return; }
    box.innerHTML = `<div class="tfacts"><div><b>${j.firstSeen ? ago(Date.now() / 1000 - j.firstSeen) + ' ago' : '—'}</b><span>${j.capped ? 'at least this old (oldest of ' + int(j.scanned) + ' transactions read)' : 'first transaction of this wallet'}</span></div><div><b>${j.fundedSOL != null ? j.fundedSOL.toFixed(3) + ' SOL' : '—'}</b><span>first funding, from ${esc(short(j.funder))}</span></div><div><b>${int(j.siblingCount)}</b><span>other wallets that funder paid, in its latest ${int(j.funderScanned)} transactions</span></div></div>
      <div class="graph" id="g1">${graphSVG(j.funder, w, j.siblings, 'first funder')}</div>
      <p class="fine">Read from Solana: the wallet's oldest transaction, then its funder's latest transactions. A funder paying many fresh wallets is a pattern worth knowing; exchanges and bots do it too.</p>`;
    requestAnimationFrame(() => requestAnimationFrame(() => $('#g1') && $('#g1').classList.add('go')));
  } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
function recordCard(t) {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 630; const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 1200, 630); grd.addColorStop(0, '#f6f6f4'); grd.addColorStop(1, '#e9e9f3'); g.fillStyle = grd; g.fillRect(0, 0, 1200, 630);
  const blob = g.createRadialGradient(980, 120, 10, 980, 120, 420); blob.addColorStop(0, 'rgba(43,217,245,.35)'); blob.addColorStop(.5, 'rgba(139,77,247,.18)'); blob.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = blob; g.fillRect(0, 0, 1200, 630);
  const draw = img => {
    if (img) g.drawImage(img, 70, 62, 84, 75);
    g.fillStyle = '#0b0b0c'; g.font = '760 40px Inter, sans-serif'; g.fillText('SOCIAL', 170, 112);
    g.font = '700 58px Inter, sans-serif'; g.fillText(`${t.name}`.slice(0, 26), 70, 232);
    g.fillStyle = '#56565c'; g.font = '500 26px Inter, sans-serif'; g.fillText(`$${sym(t)} · dev wallet ${short(t.dev)}`, 70, 278);
    const cells = [[int(t.devMints), 'coins minted by this dev'], [int(t.devMig), 'migrated'], [t.devMints ? pct((t.devMig || 0) / t.devMints * 100) : '—', 'migration rate'], [t.devBal == null ? '—' : pct(t.devBal), 'dev still holds']];
    cells.forEach(([v, l], i) => { const x = 70 + i * 270; g.fillStyle = '#fff'; g.beginPath(); g.roundRect ? g.roundRect(x, 330, 250, 170, 22) : g.rect(x, 330, 250, 170); g.fill(); g.fillStyle = '#0b0b0c'; g.font = '650 46px ui-monospace, Menlo, monospace'; g.fillText(v, x + 24, 412); g.fillStyle = '#56565c'; g.font = '500 20px Inter, sans-serif'; g.fillText(l, x + 24, 456); });
    g.fillStyle = '#8b8b92'; g.font = '500 20px Inter, sans-serif'; g.fillText(`Read from chain data on ${new Date().toISOString().slice(0, 10)} · Verified by the chain. Known by no one.`, 70, 566);
    const a = document.createElement('a'); a.download = `social-record-${sym(t) || 'coin'}.png`; a.href = c.toDataURL('image/png'); a.click();
  };
  const svg = bubbleSVG();
  const img = new Image(); img.onload = () => draw(img); img.onerror = () => draw(null); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function lookupUI() {
  $('#lookForm').addEventListener('submit', async e => {
    e.preventDefault(); const q = $('#lookQ').value.trim(); if (!q) { out().innerHTML = '<div class="err">Type a coin name, ticker, mint or wallet first.</div>'; return; }
    out().innerHTML = '<p class="fine">Reading…</p>';
    try {
      const j = await api({ a: 'search', q }); const rows = j.rows || [];
      const exact = rows.find(t => t.id === q); if (exact) return showToken(exact);
      if (isB58(q)) { out().innerHTML = `<div class="card rec"><div class="rec-h"><span class="ph">◎</span><div><b>Wallet ${esc(short(q))}</b><small>Its first funding, and its latest pump.fun launches</small></div></div><div id="traceOut"></div><div id="scanOut"></div></div>`; traceWallet(q, $('#traceOut')); return scanWallet(q, $('#scanOut')); }
      if (!rows.length) { out().innerHTML = '<div class="err">Nothing found for that. Try the ticker or paste the mint.</div>'; return; }
      if (rows.length === 1) return showToken(rows[0]);
      out().innerHTML = `<div class="pick">${rows.map((t, i) => `<button type="button" data-i="${i}">${icon(t)}<span><b>${esc(t.name)}</b> <small style="color:var(--ink3)">$${esc(sym(t))} · ${usd(t.mcap)} · dev ${int(t.devMints)} coins</small></span></button>`).join('')}</div>`;
      out().querySelectorAll('.pick button').forEach(b => b.addEventListener('click', () => showToken(rows[+b.dataset.i])));
    } catch (err) { out().innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  });
}

// ---------- same dev
function sameUI() {
  $('#sameForm').addEventListener('submit', async e => {
    e.preventDefault(); const w1 = $('#w1').value.trim(), w2 = $('#w2').value.trim(), box = $('#sameOut');
    if (!isB58(w1) || !isB58(w2)) { box.innerHTML = '<div class="err">Paste two Solana wallet addresses.</div>'; return; }
    box.innerHTML = '<p class="fine">Finding each wallet\'s first SOL…</p>';
    try {
      const j = await api({ a: 'same', w1, w2 });
      const W = 760, H = 250, A = j.a, Bw = j.b, shared = A.funder && A.funder === Bw.funder;
      const node = (x, y, r, fill, l, s, d, side) => side ? `<g class="gn" style="transition-delay:${d}ms"><circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/><text x="${x + r + 10}" y="${y - 1}">${esc(l)}</text><text class="sub" x="${x + r + 10}" y="${y + 13}">${esc(s)}</text></g>` : `<g class="gn" style="transition-delay:${d}ms"><circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/><text x="${x}" y="${y + r + 16}" text-anchor="middle">${esc(l)}</text><text class="sub" x="${x}" y="${y + r + 29}" text-anchor="middle">${esc(s)}</text></g>`;
      const ln = (x1, y1, x2, y2, hot) => `<path class="gl" pathLength="1" d="M${x1} ${y1} C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}" style="${hot ? 'stroke:#e0453a;stroke-width:2.4' : 'stroke:#b7b7bf'}"/>`;
      let svg = `<svg viewBox="0 0 ${W} ${H}">`;
      if (shared) svg += ln(380, 52, 170, 178, 1) + ln(380, 52, 590, 178, 1) + node(380, 40, 14, '#0b0b0c', short(A.funder), 'funded both', 0, 1);
      else svg += (A.funder ? ln(170, 52, 170, 178, A.funder === w2) + node(170, 40, 11, '#56565c', short(A.funder), 'funded the first', 0, 1) : '') + (Bw.funder ? ln(590, 52, 590, 178, Bw.funder === w1) + node(590, 40, 11, '#56565c', short(Bw.funder), 'funded the second', 80, 1) : '');
      svg += node(170, 190, 13, j.linked ? '#e0453a' : '#3A7BFA', short(w1), 'first wallet', 200) + node(590, 190, 13, j.linked ? '#e0453a' : '#3A7BFA', short(w2), 'second wallet', 260) + '</svg>';
      box.innerHTML = `<div class="card"><div class="verdict ${j.linked ? 'yes' : 'no'}"><span class="big">${j.linked ? 'Linked by first funding' : 'No link in first funding'}</span></div>
        <ul class="ev">${j.evidence.length ? j.evidence.map(x => `<li><b>${esc(x.text)}</b> ${x.who ? esc(short(x.who)) : ''}</li>`).join('') : `<li>The first wallet's first SOL came from ${esc(short(A.funder))}; the second's from ${esc(short(Bw.funder))}. Neither paid the other in that first transfer, and neither funder's latest payments reach the other wallet.</li>`}</ul>
        <div class="graph" id="g2" style="margin:0 22px 22px">${svg}</div></div>`;
      requestAnimationFrame(() => requestAnimationFrame(() => $('#g2') && $('#g2').classList.add('go')));
    } catch (err) { box.innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  });
}

// ---------- the mint, both sides in this page, and an offline verifier
let myKey = null, lastSigned = null;
function mintUI() {
  const steps = $$('#mintSteps li');
  const set = (i, v, ok) => { const li = steps[i]; li.classList.add('on'); decode(li.querySelector('code'), v, 600); setTimeout(() => { li.classList.remove('on'); li.classList.add('done'); if (ok) li.classList.add('ok'); }, 650); };
  const wait = ms => new Promise(r => setTimeout(r, still ? 0 : ms));
  const cut = h => h.length > 64 ? h.slice(0, 30) + '…' + h.slice(-30) : h;
  $('#ktabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#ktabs button').forEach(x => x.classList.toggle('on', x === b)); $$('.kpane').forEach(p => { p.hidden = p.dataset.k !== b.dataset.k; }); });
  $('#mintGo').addEventListener('click', async () => {
    const go = $('#mintGo'); go.disabled = true; $('#signGo').disabled = true; $('#mintMsg').textContent = 'Making a 2048-bit RSA issuer key in your browser…';
    steps.forEach(li => { li.classList.remove('on', 'done', 'ok'); li.querySelector('code').textContent = '—'; });
    try {
      const iss = await B.newIssuer(); const kp = nacl.sign.keyPair(); myKey = kp;
      set(0, B.hex(kp.publicKey)); await wait(750);
      const m = await B.fdh(kp.publicKey, iss.n); const { blinded, r } = B.blind(m, iss);
      set(1, cut(B.hex(blinded))); await wait(750);
      const sb = B.signBlinded(blinded, iss); set(2, cut(B.hex(sb))); await wait(750);
      const s = B.unblind(sb, r, iss); set(3, cut(B.hex(s))); await wait(750);
      const ok = B.verify(s, m, iss); set(4, ok ? 'valid signature on your key · the issuer only ever saw step 2' : 'check failed', ok);
      $('#mintMsg').textContent = ok ? `Key ${B.hex(kp.publicKey).slice(0, 8)}… is provably paid for, and unlinkable to the payment.` : 'The check failed. Run it again.';
      $('#signGo').disabled = !ok;
    } catch (e) { $('#mintMsg').textContent = 'Your browser could not run it: ' + e.message; }
    go.disabled = false; go.textContent = 'Run it again';
  });
  $('#signGo').addEventListener('click', () => {
    if (!myKey) return;
    const stmt = `launch · $EXAMPLE · ${new Date().toISOString()}`, msg = B.msgBytes(stmt);
    const sig = nacl.sign.detached(msg, myKey.secretKey), ok = nacl.sign.detached.verify(msg, sig, myKey.publicKey);
    lastSigned = { pk: B.hex(myKey.publicKey), stmt, sig: B.hex(sig) };
    $('#mintMsg').innerHTML = `Signed "${esc(stmt)}" with key ${lastSigned.pk.slice(0, 8)}…<br>signature ${lastSigned.sig.slice(0, 48)}… · ${ok ? 'verifies ✓' : 'failed'}. Check it yourself in Verify a launch.`;
  });
  const unhex = h => { h = h.trim().replace(/^0x/, ''); if (!/^[0-9a-f]*$/i.test(h) || h.length % 2) throw new Error('not hex'); return new Uint8Array(h.match(/../g).map(x => parseInt(x, 16))); };
  $('#vFill').addEventListener('click', () => { if (!lastSigned) { $('#vOut').textContent = 'Mint a key and sign a launch first, in the Mint tab.'; return; } $('#vPk').value = lastSigned.pk; $('#vMsg').value = lastSigned.stmt; $('#vSig').value = lastSigned.sig; $('#vOut').textContent = 'Filled. Change one character anywhere and verify again.'; });
  $('#vf').addEventListener('submit', e => {
    e.preventDefault();
    try { const pk = unhex($('#vPk').value), sig = unhex($('#vSig').value); if (pk.length !== 32) throw new Error('a public key is 32 bytes (64 hex characters)'); if (sig.length !== 64) throw new Error('a signature is 64 bytes (128 hex characters)');
      const ok = nacl.sign.detached.verify(B.msgBytes($('#vMsg').value), sig, pk);
      $('#vOut').innerHTML = ok ? '<span style="color:var(--up)">✓ Valid. This key signed exactly this statement.</span>' : '<span style="color:var(--dn)">✗ Not valid. The key, the statement or the signature does not match.</span>';
    } catch (err) { $('#vOut').textContent = 'Check the input: ' + err.message + '.'; }
  });
}


function bubbleSVG() { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="140 180 720 640">' + $('#bub').innerHTML.replace('url(#sg)', 'url(#q)').replace('<path', '<defs><linearGradient id="q" gradientUnits="userSpaceOnUse" x1="840" y1="170" x2="170" y2="840"><stop offset="0" stop-color="#2BD9F5"/><stop offset=".48" stop-color="#3A7BFA"/><stop offset="1" stop-color="#8B4DF7"/></linearGradient></defs><path') + '</svg>'; }
// ---------- the living background: a dot field that breathes, leans to the cursor,
// ripples for every new launch, and now and then links a few wallets to one key
const bgfx = { ripple: () => {} }; window.SOCIAL_BG = bgfx;
function background() {
  const cv = $('#bg'); if (!cv) return; const g = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, dots = [], mx = -999, my = -999, tx = -999, ty = -999, t = 0, last = 0, on = true;
  const ripples = [], links = []; const SP = touch ? 34 : 28;
  const mk = new Image(); let mkOk = false; mk.onload = () => { mkOk = true; }; mk.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(bubbleSVG());
  const bubs = Array.from({ length: 0 }, () => ({ x: Math.random(), y: Math.random(), s: 14 + Math.random() * 18, v: 8 + Math.random() * 14, a: .07 + Math.random() * .1, ph: Math.random() * 6.283 }));
  const COL = { first: [15, 157, 107], repeat: [201, 138, 6], serial: [224, 69, 58], key: [58, 123, 250] };
  const size = () => {
    dpr = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    dots = []; for (let y = SP / 2; y < H + SP; y += SP) for (let x = SP / 2; x < W + SP; x += SP) dots.push({ x, y, o: Math.random() * 6.283 });
  };
  size(); addEventListener('resize', size);
  if (!touch) addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; }, { passive: true });
  document.addEventListener('pointerleave', () => { tx = ty = -999; });
  bgfx.ripple = (k = 'key') => { if (still || ripples.length > 6) return; ripples.push({ x: W * (.08 + Math.random() * .84), y: H * (.12 + Math.random() * .8), r: 0, c: COL[k] || COL.key, life: 1 }); };
  const linkSome = () => {
    if (!dots.length) return; const cx = W * (.15 + Math.random() * .7), cy = H * (.2 + Math.random() * .6);
    const near = dots.filter(d => Math.hypot(d.x - cx, d.y - cy) < 260 && Math.hypot(d.x - cx, d.y - cy) > 90).sort(() => Math.random() - .5).slice(0, 4);
    links.push({ cx, cy, to: near, k: 0, life: 1 });
  };
  const frame = now => {
    if (!still) requestAnimationFrame(frame);
    if (!on || document.hidden) return;
    if (now - last < 33) return; const dt = Math.min(.1, (now - last) / 1000); last = now; t += dt;
    mx += (tx - mx) * .12; my += (ty - my) * .12;
    g.clearRect(0, 0, W, H);
    for (const r of ripples) { r.r += dt * 260; r.life -= dt * .38; }
    while (ripples.length && ripples[0].life <= 0) ripples.shift();
    for (const d of dots) {
      const wave = Math.sin(d.x * .006 + d.y * .004 - t * .9 + d.o * .15) * .5 + .5;
      let a = .06 + wave * .09, r = .85 + wave * .55, ox = 0, oy = 0, col = null;
      const dx = d.x - mx, dy = d.y - my, dist = Math.hypot(dx, dy);
      if (dist < 200) { const k = 1 - dist / 200; a += k * .36; r += k * 1.6; ox = dx / (dist || 1) * k * 7; oy = dy / (dist || 1) * k * 7; col = COL.key; }
      for (const rp of ripples) { const dd = Math.abs(Math.hypot(d.x - rp.x, d.y - rp.y) - rp.r); if (dd < 34) { const k = (1 - dd / 34) * rp.life; a += k * .62; r += k * 2; col = rp.c; } }
      g.fillStyle = col ? `rgba(${col[0]},${col[1]},${col[2]},${Math.min(.75, a).toFixed(3)})` : `rgba(11,11,12,${a.toFixed(3)})`;
      g.beginPath(); g.arc(d.x + ox, d.y + oy, r, 0, 6.283); g.fill();
    }
    if (mkOk) for (const b of bubs) {
      b.y -= b.v * dt / H; if (b.y < -.06) { b.y = 1.06; b.x = Math.random(); }
      const x = b.x * W + Math.sin(t * .6 + b.ph) * 18, y = b.y * H; g.globalAlpha = b.a; g.drawImage(mk, x - b.s / 2, y - b.s * .45, b.s, b.s * .89); g.globalAlpha = 1;
    }
    for (const L of links) {
      L.k = Math.min(1, L.k + dt * .9); L.life -= dt * .22; const al = Math.max(0, Math.min(1, L.life * 1.6)) * .5;
      for (const d of L.to) {
        const x2 = L.cx + (d.x - L.cx) * L.k, y2 = L.cy + (d.y - L.cy) * L.k;
        const gr = g.createLinearGradient(L.cx, L.cy, x2, y2); gr.addColorStop(0, `rgba(58,123,250,${al})`); gr.addColorStop(1, `rgba(139,77,247,${al * .6})`);
        g.strokeStyle = gr; g.lineWidth = 1.2; g.beginPath(); g.moveTo(L.cx, L.cy); g.lineTo(x2, y2); g.stroke();
        g.fillStyle = `rgba(224,69,58,${al})`; g.beginPath(); g.arc(x2, y2, 2.4, 0, 6.283); g.fill();
      }
      g.fillStyle = `rgba(58,123,250,${al + .1})`; g.beginPath(); g.arc(L.cx, L.cy, 4, 0, 6.283); g.fill();
    }
    while (links.length && links[0].life <= 0) links.shift();
  };
  if (still) { last = -1e9; frame(performance.now()); return; }
  requestAnimationFrame(frame);
  setInterval(() => { if (!document.hidden) linkSome(); }, 5200); setTimeout(linkSome, 1800);
}


// ---------- manifesto: words light up with the scroll
function manifesto() {
  const sec = $('#mani'), el = $('#maniT'); if (!sec || !el) return;
  const words = el.textContent.trim().split(/\s+/); el.innerHTML = words.map(w => `<span class="mw${/public|verified|yours/i.test(w) ? ' hi' : ''}">${esc(w)}</span>`).join(' ');
  const spans = $$('.mw', el);
  const tick = () => { const r = sec.getBoundingClientRect(), span = sec.offsetHeight - innerHeight, p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 1; const n = Math.round(p * spans.length * 1.12); spans.forEach((s, i) => s.classList.toggle('on', i < n)); };
  if (still) { spans.forEach(s => s.classList.add('on')); return; }
  addEventListener('scroll', tick, { passive: true }); tick();
}

// ---------- the chain right now: an hour of throughput, live
let perf = [];
async function loadPerf() {
  try {
    const j = await api({ a: 'perf' }); perf = (j.pts || []).filter(p => p.tps != null); if (!perf.length) return;
    LN.oneSeries = perf.every(p => p.user == null || Math.abs(p.user - p.tps) <= Math.max(1, p.tps * .005));
    $('#lgUser').hidden = LN.oneSeries; $('#lgAll').lastChild.textContent = LN.oneSeries ? 'transactions per second' : 'all transactions'; $('#kUserL').textContent = LN.oneSeries ? 'tx/s, last minute' : 'non-vote tx/s, last minute';
    drawTps(); const st = $('#chainState'); st.textContent = 'live'; st.classList.add('ok'); const last = perf[perf.length - 1];
    $('#tpsNow').textContent = `${int(last.tps)} tx/s now`; if (last.user != null) tween($('#kUser'), last.user, int, 900);
    const ms = perf.map(p => p.slotMs).filter(Boolean); if (ms.length) tween($('#kBlock'), ms.reduce((a, b) => a + b, 0) / ms.length, v => Math.round(v) + ' ms', 900);
  } catch (e) { const st = $('#chainState'); st.textContent = 'reconnecting'; st.classList.remove('ok'); }
}
function drawTps() {
  const W = 900, H = 260, P = perf, mx = Math.max(...P.map(p => p.tps)) * 1.1, X = i => i / Math.max(1, P.length - 1) * W, Y = v => H - 10 - v / mx * (H - 24);
  const smooth = pts => pts.map((q, i) => { if (!i) return `M${q[0].toFixed(1)} ${q[1].toFixed(1)}`; const a = pts[i - 1], cx = (a[0] + q[0]) / 2; return `C${cx.toFixed(1)} ${a[1].toFixed(1)} ${cx.toFixed(1)} ${q[1].toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`; }).join(' ');
  const l1 = smooth(P.map((p, i) => [X(i), Y(p.tps)])), l2 = smooth(P.map((p, i) => [X(i), Y(p.user || 0)]));
  $('#tpsLine').setAttribute('d', l1); $('#tpsArea').setAttribute('d', l1 + ` L${W} ${H} L0 ${H} Z`); $('#uLine').setAttribute('d', LN.oneSeries ? '' : l2); $('#uArea').setAttribute('d', LN.oneSeries ? '' : l2 + ` L${W} ${H} L0 ${H} Z`);
  if (!$('#tpsGrid').children.length) $('#tpsGrid').innerHTML = [0, 1, 2, 3, 4].map(i => `<line x1="0" x2="${W}" y1="${10 + i * (H - 24) / 4}" y2="${10 + i * (H - 24) / 4}" stroke="rgba(0,0,0,.06)" vector-effect="non-scaling-stroke"/>`).join('');
  for (const id of ['#tpsLine', '#uLine']) { const pa = $(id); if (pa._drawn || still || !pa.getAttribute('d')) continue; pa._drawn = 1; const L = pa.getTotalLength(); pa.style.strokeDasharray = L; pa.style.strokeDashoffset = L; pa.getBoundingClientRect(); pa.style.transition = 'stroke-dashoffset 2.2s cubic-bezier(.2,.7,.1,1)'; pa.style.strokeDashoffset = 0; setTimeout(() => { pa.style.strokeDasharray = ''; pa.style.transition = ''; }, 2400); }
}
function tpsHover() {
  const svg = $('#tpsChart'); if (!svg) return;
  svg.addEventListener('pointermove', e => { if (!perf.length) return; const r = svg.getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), i = Math.round(k * (perf.length - 1)), p = perf[i]; const x = i / Math.max(1, perf.length - 1) * 900; const c = $('#tpsCur'); c.setAttribute('x1', x); c.setAttribute('x2', x); c.setAttribute('opacity', 1); const mins = perf.length - 1 - i; $('#tpsHover').textContent = `${mins ? mins + ' min ago' : 'last minute'} · ${int(p.tps)} tx/s${LN.oneSeries ? '' : ' · ' + int(p.user) + ' non-vote'}`; });
  svg.addEventListener('pointerleave', () => { $('#tpsCur').setAttribute('opacity', 0); $('#tpsHover').textContent = ''; });
}

// ---------- the network, live: launches cluster around their dev wallets
function netGraph() {
  const cv = $('#net'); if (!cv) return; const g = cv.getContext('2d'); let W = 0, H = 0, on = false;
  const devs = new Map(), moons = new Map(); let hover = null, rot = 0, last = performance.now();
  const COL = { first: '#0f9d6b', repeat: '#c98a06', serial: '#e0453a' }, GA = 2.39996323;
  // radius from the wallet's real coin count: the more coins, the closer to the middle
  const rho = m => 1 - Math.pow(Math.min(1, Math.log10((m || 0) + 1) / 4.5), 1.6) * .88;
  const RINGS = [[1000, '1,000+ coins'], [100, '100+'], [10, '10+']];
  const size = () => { const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener('resize', size);
  new IntersectionObserver(es => { on = es[0].isIntersecting; }).observe(cv);
  const add = () => {
    const now = performance.now();
    for (const t of [...sess.values()].slice(-160)) {
      if (moons.has(t.id) || !t.dev) continue;
      let d = devs.get(t.dev);
      if (!d) { const a = Math.random() * 6.283; d = { dev: t.dev, t, mints: 0, kids: [], x: W / 2 + Math.cos(a) * W * .6, y: H / 2 + Math.sin(a) * H * .6, born: now }; devs.set(t.dev, d); }
      d.mints = Math.max(d.mints, t.devMints || 0); d.t = t;
      const m = { t, d, col: COL[kind(t.devMints)] || '#8b8b92', born: now, x: d.x, y: d.y, j: d.kids.length }; moons.set(t.id, m); d.kids.push(m);
    }
    [...devs.values()].sort((a, b) => a.born - b.born || (a.dev < b.dev ? -1 : 1)).forEach((d, k) => { d.k = k; d.r = Math.min(15, 4.2 + Math.log10(d.mints + 1) * 2.5); });
    $('#netN').textContent = `${moons.size} launches · ${devs.size} dev wallets, seen live`;
  };
  bgfx.netAdd = add;
  const pick = (x, y) => { let best = null, bd = 1e9; for (const n of [...devs.values(), ...moons.values()]) { const d = Math.hypot(n.x - x, n.y - y), r = (n.r || 4) + 5; if (d < r && d < bd) { bd = d; best = n; } } return best; };
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(); hover = pick(e.clientX - r.left, e.clientY - r.top); const tip = $('#netTip');
    if (!hover) { tip.hidden = true; cv.style.cursor = 'default'; return; }
    const isDev = !hover.d, t = hover.t, d = isDev ? hover : hover.d; tip.hidden = false; tip.style.left = hover.x + 'px'; tip.style.top = hover.y + 'px'; cv.style.cursor = isDev ? 'default' : 'pointer';
    tip.innerHTML = isDev ? `<b>Dev wallet ${esc(short(d.dev))}</b>${int(d.mints)} coins minted · ${d.kids.length} seen live` : `<b>$${esc(sym(t))}</b>${esc(t.name)}<br>dev wallet: ${int(t.devMints)} coins`;
  });
  cv.addEventListener('pointerleave', () => { hover = null; $('#netTip').hidden = true; });
  cv.addEventListener('click', () => { if (hover && hover.d) openToken(hover.t.id); });
  const step = now => {
    requestAnimationFrame(step); const dt = Math.min(.05, (now - last) / 1000); last = now; if (!on || document.hidden || !W) return;
    if (!still) rot += dt * .035;
    const cx = W / 2, cy = H / 2 + 4, rx = W * .45, ry = H * .43, D = [...devs.values()];
    for (const d of D) { const a = d.k * GA + rot, q = rho(d.mints); d.tx = cx + Math.cos(a) * q * rx; d.ty = cy + Math.sin(a) * q * ry; }
    for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length; j++) { const a = D[i], b = D[j], dx = b.tx - a.tx, dy = b.ty - a.ty, dd = Math.hypot(dx, dy) || 1, min = a.r + b.r + 14; if (dd < min) { const k = (min - dd) / dd * .5; a.tx -= dx * k; a.ty -= dy * k; b.tx += dx * k; b.ty += dy * k; } }
    for (const d of D) { d.x += (d.tx - d.x) * Math.min(1, dt * 3.2); d.y += (d.ty - d.y) * Math.min(1, dt * 3.2); }
    g.clearRect(0, 0, W, H);
    g.setLineDash([3, 5]); g.lineWidth = 1; g.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const [m, label] of RINGS) { const q = rho(m); g.strokeStyle = 'rgba(11,11,12,.09)'; g.beginPath(); g.ellipse(cx, cy, q * rx, q * ry, 0, 0, 6.283); g.stroke(); g.fillStyle = 'rgba(11,11,12,.32)'; g.fillText(label, cx + q * rx * .707 + 6, cy - q * ry * .707 - 4); }
    g.setLineDash([]);
    const hd = hover ? (hover.d || hover) : null;
    for (const m of moons.values()) {
      const d = m.d, n = Math.max(1, Math.min(7, d.kids.length)), orb = d.r + 10 + Math.floor(m.j / 7) * 7, a = m.j * (6.283 / n) + (still ? 0 : now / 1000) * (.5 + (d.k % 3) * .12);
      const tx = d.x + Math.cos(a) * orb, ty = d.y + Math.sin(a) * orb; m.x += (tx - m.x) * Math.min(1, dt * 6); m.y += (ty - m.y) * Math.min(1, dt * 6);
      g.strokeStyle = hd === d ? 'rgba(58,123,250,.75)' : 'rgba(11,11,12,.14)'; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(m.x, m.y); g.stroke();
    }
    for (const d of D) {
      if (d.mints >= 100) { g.fillStyle = 'rgba(224,69,58,.07)'; g.beginPath(); g.arc(d.x, d.y, d.r + 9 + Math.sin(now / 600 + d.k) * 2, 0, 6.283); g.fill(); }
      g.fillStyle = hd && hd !== d ? 'rgba(11,11,12,.35)' : '#0b0b0c'; g.beginPath(); g.arc(d.x, d.y, d.r, 0, 6.283); g.fill();
      if (d.r > 10.5) { g.fillStyle = '#fff'; g.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace'; g.textAlign = 'center'; g.fillText(d.mints >= 1000 ? Math.round(d.mints / 1000) + 'k' : String(d.mints), d.x, d.y + .5); }
    }
    for (const m of moons.values()) {
      const age = (now - m.born) / 1000;
      if (age < 2.4) { g.strokeStyle = m.col; g.globalAlpha = Math.max(0, 1 - age / 2.4); g.lineWidth = 1.5; g.beginPath(); g.arc(m.x, m.y, 4 + age * 16, 0, 6.283); g.stroke(); g.globalAlpha = 1; g.lineWidth = 1; }
      g.fillStyle = m.col; g.globalAlpha = hd && hd !== m.d ? .3 : 1; g.beginPath(); g.arc(m.x, m.y, hover === m ? 5.6 : 4, 0, 6.283); g.fill(); g.globalAlpha = 1;
    }
  };
  requestAnimationFrame(step);
}

// ---------- exposure: what anyone can read about a wallet
function expoUI() {
  $('#expoForm').addEventListener('submit', async e => {
    e.preventDefault(); const w = $('#expoQ').value.trim(), box = $('#expoOut');
    if (!isB58(w)) { box.innerHTML = '<div class="err">Paste a Solana wallet address.</div>'; return; }
    box.innerHTML = '<p class="fine">Reading the wallet from Solana…</p>';
    const [W1, T, D] = await Promise.allSettled([api({ a: 'wallet', w }), api({ a: 'trace', w }), api({ a: 'dev', w })]);
    if (W1.status !== 'fulfilled') { box.innerHTML = `<div class="err">${esc(W1.reason.message)}</div>`; return; }
    const wl = W1.value, tr = T.status === 'fulfilled' ? T.value : {}, dv = D.status === 'fulfilled' ? D.value : {};
    const now = Date.now() / 1000, ageD = tr.firstSeen ? (now - tr.firstSeen) / 86400 : null;
    const facts = [
      { v: ageD == null ? '—' : ageD < 1 ? 'under a day' : Math.round(ageD) + ' days', l: tr.capped ? 'old, at least (its oldest transaction we reached)' : 'since its first transaction', tell: ageD != null && ageD >= 30 },
      { v: (wl.txCapped ? '1,000+' : int(wl.txs)), l: `transactions, over ${int(wl.activeDays)} active days`, tell: wl.txs >= 1000 || wl.activeDays >= 30 },
      { v: int(wl.tokens), l: `tokens held right now · ${wl.sol == null ? '—' : wl.sol.toFixed(3)} SOL`, tell: wl.tokens >= 10 },
      { v: tr.funder ? short(tr.funder) : '—', l: tr.funder ? `paid it first${tr.fundedSOL != null ? ', ' + tr.fundedSOL.toFixed(2) + ' SOL' : ''}` : 'no first funder found', tell: !!tr.funder },
      { v: tr.funder ? int(tr.siblingCount) : '—', l: 'other wallets that same funder paid recently', tell: (tr.siblingCount || 0) >= 5, warn: (tr.siblingCount || 0) >= 5 },
      { v: int((dv.coins || []).length), l: `pump.fun launches in its latest transactions${dv.devMints != null ? ` · ${int(dv.devMints)} coins minted in total` : ''}`, tell: (dv.coins || []).length > 0 || (dv.devMints || 0) > 0, warn: (dv.devMints || 0) >= 100 },
    ];
    const tells = facts.filter(f => f.tell).length, max = facts.length;
    box.innerHTML = `<div class="card ex"><div class="ex-top"><div class="gauge"><svg viewBox="0 0 120 120"><defs><linearGradient id="gaugeG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2BD9F5"/><stop offset=".5" stop-color="#3A7BFA"/><stop offset="1" stop-color="#e0453a"/></linearGradient></defs><circle class="bg" cx="60" cy="60" r="50"/><circle class="fg" cx="60" cy="60" r="50" pathLength="1"/></svg><div class="gv"><div><b>${tells}/${max}</b><span>public tells</span></div></div></div>
      <div class="ex-h"><b>${tells >= 4 ? 'This wallet says a lot.' : tells >= 2 ? 'This wallet says something.' : 'This wallet says little.'}</b><p>A tell is anything an observer can use to tie ${esc(short(w))} to other wallets or to a pattern. Everything below is public, read live from Solana.</p></div></div>
      <div class="ex-facts">${facts.map(f => `<div class="xf${f.warn ? ' warn' : ''}"><b>${esc(f.v)}</b><span>${esc(f.l)}</span></div>`).join('')}</div>
      ${tr.funder ? `<div class="graph" id="g3">${graphSVG(tr.funder, w, tr.siblings || [], 'paid it first')}</div>` : ''}</div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => { const fg = $('#expoOut .fg'); if (fg) fg.style.strokeDashoffset = String(1 - tells / max); $$('#expoOut .xf').forEach((x, i) => setTimeout(() => x.classList.add('in'), 120 * i)); const g3 = $('#g3'); if (g3) g3.classList.add('go'); }));
  });
}

// ---------- blind signature, told by the scroll
function blindScene() {
  const sec = $('#blind'); if (!sec) return; const env = $('#env'), cap = $('#blCap'), line = $('#blLine'), bar = $('#blBar'), chk = $('#blCheck'), track = $('.bl-track', sec), math = $$('#blMath li');
  const CAPS = ['Your browser makes a key.', 'It blinds the key, wrapping it in a number only you know.', 'The issuer receives only the wrap.', 'It signs the wrap without being able to open it.', 'Back home, your browser takes the wrap off.', 'The signature still holds on your real key. The issuer never saw it.'];
  const vert = matchMedia('(max-width:600px)'); let ph = -1, ran = false;
  const cut = h => h.length > 12 ? h.slice(0, 6) + '…' + h.slice(-4) : h;
  // the scene runs the real exchange once, in this browser, and shows its numbers
  new IntersectionObserver(async (es, o) => {
    if (!es[0].isIntersecting || ran) return; ran = true; o.disconnect();
    try {
      const kp = myId || nacl.sign.keyPair(), pkh = B.hex(kp.publicKey); $('#envKey').textContent = `ed25519 · ${pkh.slice(0, 4)}…${pkh.slice(-4)}`;
      const iss = await B.newIssuer(), m = await B.fdh(kp.publicKey, iss.n), { blinded, r } = B.blind(m, iss), sb = B.signBlinded(blinded, iss), s = B.unblind(sb, r, iss), ok = B.verify(s, m, iss);
      const vals = [cut(pkh), cut(B.hex(blinded)), `${iss.n.toString(2).length}-bit number`, cut(B.hex(sb)), cut(B.hex(s)), ok ? 'true ✓' : 'false'];
      math.forEach((li, k) => { li.querySelector('i').textContent = vals[k]; }); $('#envHex').textContent = cut(B.hex(blinded));
      if (!ok) chk.textContent = 'check failed';
    } catch (e) { console.error('blind', e); }
  }, { rootMargin: '600px 0px' }).observe(sec);
  const set = p => {
    const n = p < .16 ? 0 : p < .32 ? 1 : p < .5 ? 2 : p < .66 ? 3 : p < .84 ? 4 : 5;
    if (n !== ph) { ph = n; cap.classList.add('swap'); setTimeout(() => { cap.textContent = CAPS[n]; cap.classList.remove('swap'); }, 200); math.forEach((li, k) => { li.classList.toggle('on', k === n); li.classList.toggle('done', k < n); }); }
    const v = vert.matches, dist = Math.max(0, v ? track.offsetHeight - env.offsetHeight : track.offsetWidth - env.offsetWidth);
    const go = p < .32 ? 0 : p < .5 ? (p - .32) / .18 : p < .66 ? 1 : p < .84 ? 1 - (p - .66) / .18 : 0;
    const e = go * go * (3 - 2 * go); env.style.transform = v ? `translateY(${(e * dist).toFixed(1)}px)` : `translateX(${(e * dist).toFixed(1)}px)`;
    env.classList.toggle('wrapped', p >= .16 && p < .84); env.classList.toggle('stamped', p >= .55); env.classList.toggle('open', p >= .84);
    const lp = (Math.min(1, p / .5) * 100).toFixed(1) + '%'; if (v) { line.style.height = lp; line.style.width = '100%'; } else { line.style.width = lp; line.style.height = '100%'; }
    chk.classList.toggle('on', p >= .9); bar.style.width = (p * 100).toFixed(1) + '%';
  };
  const tick = () => { const r = sec.getBoundingClientRect(), span = sec.offsetHeight - innerHeight; set(span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 1); };
  if (still) { set(1); return; }
  addEventListener('scroll', tick, { passive: true }); addEventListener('resize', tick); tick();
}

// ---------- live number cards lean toward the cursor
function tilt() {
  if (touch || still) return;
  $$('.tilt').forEach(c => {
    c.addEventListener('pointermove', e => { if (!c.classList.contains('vis')) return; const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; c.style.transform = `perspective(700px) rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg) translateY(-2px)`; });
    c.addEventListener('pointerleave', () => { c.style.transform = ''; });
  });
}

// ---------- record cards stack like a deck as you scroll
function deck() {
  const cards = $$('.facts.stack .fact'); if (!cards.length || still) return;
  const tick = () => {
    if (innerWidth <= 900) { cards.forEach(c => { c.style.scale = ''; }); return; }
    const tops = cards.map(c => c.getBoundingClientRect().top);
    cards.forEach((c, i) => { let k = 0; for (let j = i + 1; j < cards.length; j++) { const stick = 96 + j * 18; k += Math.max(0, Math.min(1, 1 - (tops[j] - stick) / 260)); } c.style.scale = String(1 - k * 0.028); c.style.filter = k > 0.05 ? `brightness(${(1 - k * 0.025).toFixed(3)})` : ''; });
  };
  addEventListener('scroll', tick, { passive: true }); addEventListener('resize', tick); tick();
}

// ---------- signed posts: anonymous, and anyone can check them
const b64u = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function identSVG(pk) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', pk)); const hue = h[0] / 255, cA = `hsl(${190 + hue * 80},90%,55%)`, cB = `hsl(${250 + hue * 40},85%,62%)`;
  let r = ''; for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (h[1 + y * 3 + x] > 110) { const c = (x + y) % 2 ? cA : cB; r += `<rect x="${x}" y="${y}" width="1" height="1" rx=".18" fill="${c}"/>`; if (x < 2) r += `<rect x="${4 - x}" y="${y}" width="1" height="1" rx=".18" fill="${c}"/>`; }
  return `<svg viewBox="0 0 5 5">${r}</svg>`;
}
async function postCard(msg, pk, sig) {
  const ok = (() => { try { return nacl.sign.detached.verify(B.msgBytes(msg), sig, pk); } catch { return false; } })(); const hx = B.hex(pk);
  return `<div class="post"><div class="post-h">${await identSVG(pk)}<div><b>anon ${hx.slice(0, 6)}…${hx.slice(-6)}</b><small>ed25519 public key</small></div></div><p>${esc(msg)}</p><span class="ok${ok ? '' : ' bad'}">${ok ? '✓ signed by this anon, checked in your browser' : '✗ signature does not match'}</span></div>`;
}
function postUI() {
  const ta = $('#pText'); ta.addEventListener('input', () => { $('#pCount').textContent = `${ta.value.length} / 280`; });
  $('#pf').addEventListener('submit', async e => {
    e.preventDefault(); const m = ta.value.trim(); if (!m) { $('#pOut').innerHTML = '<p class="msg">Write something first.</p>'; return; }
    const kp = myId || nacl.sign.keyPair(); const sig = nacl.sign.detached(B.msgBytes(m), kp.secretKey);
    const link = `${location.origin}${location.pathname}#p=${b64u(B.msgBytes(JSON.stringify({ m, k: B.hex(kp.publicKey), s: B.hex(sig) })))}`;
    $('#pOut').innerHTML = await postCard(m, kp.publicKey, sig) + `<div class="row-b"><button class="btn dark" type="button" id="pCopy">Copy the link</button><span class="mono fine">Anyone who opens it can check it was this anon.</span></div>`;
    $('#pCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); $('#pCopy').textContent = 'Copied'; } catch { prompt('Copy this link', link); } });
  });
}
async function sharedPost() {
  if (!location.hash.startsWith('#p=')) return;
  try {
    const j = JSON.parse(new TextDecoder().decode(unb64u(location.hash.slice(3))));
    const un = h => new Uint8Array(String(h).match(/../g).map(x => parseInt(x, 16)));
    const card = document.createElement('div'); card.className = 'card shared'; card.innerHTML = `<button class="x" type="button" aria-label="Close">×</button><div style="padding:6px 0 18px">${await postCard(String(j.m).slice(0, 280), un(j.k), un(j.s))}</div>`;
    document.body.appendChild(card); card.querySelector('.x').addEventListener('click', () => card.remove());
  } catch { }
}


// ---------- launch: pump.fun from your own wallet, StonkFun made ready, both recorded under your anon ID
const TAG = 'C18RTguzKBEUJhTP2wjjyYaubNEiPrabcaQxcxEf5Me5';
const LN = { venue: 'pump', file: null, url: null, pair: null, caps: null, busy: false, rows: [], pairs: [] };
const STEPS = {
  pump: [['Details stored', 'Image and description saved'], ['Transaction built', 'A pump.fun create, built by PumpPortal'], ['You sign', 'In your own wallet. Nothing signs for you'], ['Mint key signs', 'A fresh key made in this page'], ['On Solana', 'Sent and confirmed']],
  stonk: [['Details ready', 'Copied, with the image saved'], ['Launched on StonkFun', 'On StonkFun\'s own site, paired as you choose'], ['Recorded', 'A memo on Solana from the dev wallet, signed by your anon ID']],
};
const lnMsg = (t, ok) => { const m = $('#lnMsg'); m.textContent = t || ''; m.classList.toggle('ok', !!ok); };
const lnVals = () => ({ name: $('#lnName').value.trim(), symbol: $('#lnSym').value.trim().replace(/^\$+/, ''), description: $('#lnDesc').value.trim(), twitter: $('#lnX').value.trim(), telegram: $('#lnTg').value.trim(), website: $('#lnWeb').value.trim() });
const anonB58 = () => myId ? WL.b58enc(myId.publicKey) : null;
const hexOf = b58 => { try { return B.hex(WL.b58dec(b58)); } catch { return ''; } };
const anonLabel = hx => hx ? `anon ${hx.slice(0, 6)}…${hx.slice(-6)}` : 'anon';
function lnSteps() { $('#lnSteps').innerHTML = STEPS[LN.venue].map(([b, t], i) => `<li data-s="${i}"><b>${b}</b><span>${t}</span><code>—</code></li>`).join(''); }
function lnStep(i, state, text) { const li = $$('#lnSteps li')[i]; if (!li) return; li.classList.remove('on', 'done', 'bad'); if (state) li.classList.add(state); if (state === 'done') li.classList.add('ok'); if (text != null) decode(li.querySelector('code'), String(text), 500); }
function lnCard() {
  const v = lnVals();
  $('#lnCardName').textContent = v.name || 'Your coin'; $('#lnCardSym').textContent = '$' + (v.symbol || 'TICKER');
  $('#lnCardDesc').textContent = v.description;
  $('#lnCardVenue').textContent = LN.venue === 'pump' ? 'pump.fun · SOL curve' : `StonkFun · paired with ${LN.pair || 'a stock'}`;
  const me = anonB58(), hx = me ? hexOf(me) : '';
  $('#lnCardAnon').textContent = anonLabel(hx);
  const mine = me ? LN.rows.filter(r => r.ok && r.anon === me).length : 0;
  $('#lnCardRec').textContent = mine ? `${mine} coin${mine > 1 ? 's' : ''} on this anon's record` : 'signs this launch';
  if (myId && $('#lnCardId').dataset.k !== hx) { $('#lnCardId').dataset.k = hx; identSVG(myId.publicKey).then(svg => { $('#lnCardId').innerHTML = svg; }); }
}
function lnImg(f) {
  if (!f) return;
  if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) return lnMsg('Use a PNG, JPG, GIF or WebP image.');
  if (f.size > 2 * 1024 * 1024) return lnMsg('That image is over 2 MB.');
  LN.file = f; if (LN.url) URL.revokeObjectURL(LN.url); LN.url = URL.createObjectURL(f); lnMsg('');
  const pv = $('#lnImgPrev'); pv.src = LN.url; pv.hidden = false; $('#lnDrop').classList.add('has');
  const box = $('#lnCardImg'); box.innerHTML = `<img src="${LN.url}" alt="">`; box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
}
const fileData = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('Could not read the image.')); r.readAsDataURL(f); });
async function lnConfirm(sig) {
  for (let i = 0; i < 50; i++) {
    await new Promise(r => setTimeout(r, 1200));
    const r = await api({ a: 'sig', s: sig }).catch(() => ({ status: 'pending' }));
    if (r.status === 'failed') throw new Error('The transaction failed on Solana' + (r.err ? ': ' + r.err : '.'));
    if (r.status === 'confirmed' || r.status === 'finalized') return r.status;
  }
  throw new Error('Not confirmed yet. Check the transaction on Solscan before trying again.');
}
async function lnBal() { const a = WL.W.account && WL.W.account.address; if (!a) { $('#lnBal').textContent = ''; return; } try { const j = await api({ a: 'bal', w: a }); $('#lnBal').textContent = j.sol == null ? '' : `balance ${j.sol.toFixed(3)} SOL`; LN.sol = j.sol; } catch { $('#lnBal').textContent = ''; } }
function walletUI() {
  const btn = $('#wBtn'), menu = $('#wMenu');
  const paint = () => {
    if (WL.W.account) { const w = WL.W.wallet; btn.innerHTML = `${w && w.icon ? `<img src="${esc(w.icon)}" alt="">` : ''}<span class="mono">${WL.short(WL.W.account.address)}</span>`; btn.classList.add('on'); lnBal(); }
    else { btn.textContent = 'Connect wallet'; btn.classList.remove('on'); $('#lnBal').textContent = ''; }
  };
  const open = () => {
    if (WL.W.account) menu.innerHTML = '<button type="button" data-act="copy">Copy address</button><button type="button" data-act="off">Disconnect</button>';
    else {
      const ws = WL.wallets();
      menu.innerHTML = ws.length ? ws.map(w => `<button type="button" data-w="${esc(w.name)}">${w.icon ? `<img src="${esc(w.icon)}" alt="">` : ''}${esc(w.name)}</button>`).join('')
        : WL.phone() ? Object.keys(WL.openIn).map(n => `<a href="${esc(WL.openIn[n]())}">Open in ${n}</a>`).join('')
        : '<p>No Solana wallet in this browser.</p>' + Object.entries(WL.install).map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">Get ${n} ↗</a>`).join('');
    }
    menu.hidden = false;
  };
  LN.openWallet = open;
  btn.addEventListener('click', e => { e.stopPropagation(); menu.hidden ? open() : (menu.hidden = true); });
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; });
  menu.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); menu.hidden = true;
    if (b.dataset.w) { try { await WL.connect(b.dataset.w); lnMsg(''); } catch (err) { lnMsg(/reject|cancel|denied/i.test(err.message || '') ? 'The wallet did not connect.' : (err.message || 'The wallet did not connect.')); } }
    else if (b.dataset.act === 'copy') { navigator.clipboard.writeText(WL.W.account.address).then(() => lnMsg('Address copied.', true), () => { }); }
    else if (b.dataset.act === 'off') WL.disconnect();
  });
  WL.onWallet(paint); paint(); WL.resume();
}
const nice = e => /reject|cancel|denied|declined|closed/i.test((e && e.message) || '') ? 'You closed the wallet, so nothing was signed.' : ((e && e.message) || 'Something went wrong.');
async function lnRecord(mint, venue) {
  if (!myId) throw new Error('Your anon ID is not ready yet.');
  const me = WL.W.account.address, pk = anonB58(), sig = WL.b58enc(nacl.sign.detached(B.msgBytes('social:launch:' + mint), myId.secretKey));
  const bh = await api({ a: 'bh' });
  const [signed] = await WL.sign([WL.memoTx(me, (LN.caps && LN.caps.tag) || TAG, bh.blockhash, `social:launch:1:${venue}:${mint}:${pk}:${sig}`)]);
  const s = await apiPost('send', { tx: WL.b64(signed) }); await lnConfirm(s.sig); return s.sig;
}
function lnLive(mint, sig, venue) {
  LN.live = { mint, sig, venue }; const card = $('#lnCard'); card.classList.add('done');
  const box = $('#lnLive'); box.hidden = false;
  box.innerHTML = `<div class="ll-links">${venue === 'p' ? `<a href="https://pump.fun/coin/${esc(mint)}" target="_blank" rel="noopener noreferrer">pump.fun ↗</a>` : ''}<a href="https://solscan.io/token/${esc(mint)}" target="_blank" rel="noopener noreferrer">Solscan ↗</a>${sig ? `<a href="https://solscan.io/tx/${esc(sig)}" target="_blank" rel="noopener noreferrer">Transaction ↗</a>` : ''}</div>` +
    `<button class="btn dark" type="button" id="lnSign">Sign it with your anon ID</button>`;
  if (!still) for (let k = 0; k < 4; k++) setTimeout(() => bgfx.ripple(k % 2 ? 'first' : 'repeat'), k * 260);
  $('#lnSign').addEventListener('click', async () => {
    const b = $('#lnSign'); b.disabled = true; b.textContent = 'Signing…';
    try { await lnRecord(mint, venue); b.textContent = '✓ On your anon record'; lnMsg('Recorded on Solana. Anyone can check this anon launched it.', true); loadLaunches(true); }
    catch (e) { b.disabled = false; b.textContent = 'Sign it with your anon ID'; lnMsg(nice(e)); }
  });
}
async function launchPump() {
  if (LN.busy) return; const v = lnVals();
  if (!WL.W.account) { LN.openWallet(); return lnMsg('Connect a wallet to launch.'); }
  if (LN.caps && !LN.caps.blob) return lnMsg('Launches are paused until image storage is connected on this site.');
  if (!LN.file) return lnMsg('Add an image first.');
  if (!v.name || !v.symbol) return lnMsg('Give it a name and a ticker.');
  const raw = $('#lnBuy').value.trim().replace(',', '.'), buy = raw === '' ? 0 : Number(raw);
  if (!(buy >= 0 && buy <= 50)) return lnMsg('The first buy must be between 0 and 50 SOL.');
  if (LN.sol != null && buy > LN.sol) return lnMsg('That first buy is more than this wallet holds.');
  LN.busy = true; const go = $('#lnGo'); go.disabled = true; lnSteps(); lnMsg(''); $('#lnCard').classList.add('busy'); $('#lnCard').classList.remove('done'); $('#lnLive').hidden = true;
  let at = 0;
  try {
    lnStep(0, 'on', 'uploading');
    const m = await apiPost('meta', { ...v, image: await fileData(LN.file) });
    lnStep(0, 'done', m.uri.replace(/^https?:\/\//, '').slice(0, 44) + '…');
    at = 1; lnStep(1, 'on', 'building');
    const kp = nacl.sign.keyPair(), mint = WL.b58enc(kp.publicKey), me = WL.W.account.address;
    const c = await apiPost('create', { publicKey: me, mint, name: v.name, symbol: v.symbol, uri: m.uri, amount: buy });
    const tx = WL.unb64(c.tx), t0 = WL.txParts(tx);
    if (t0.keys[0] !== me || !t0.signers.includes(mint)) throw new Error('The transaction did not match this launch, so it was not signed.');
    lnStep(1, 'done', `${tx.length} bytes · mint ${WL.short(mint)}`);
    at = 2; lnStep(2, 'on', 'waiting for your wallet');
    const [signed] = await WL.sign([tx]), t1 = WL.txParts(signed), wi = t1.signers.indexOf(me), mi = t1.signers.indexOf(mint);
    if (wi < 0 || mi < 0 || WL.sigAt(signed, wi).every(x => x === 0)) throw new Error('The wallet sent the transaction back without its signature.');
    lnStep(2, 'done', 'signed by ' + WL.short(me));
    at = 3; lnStep(3, 'on');
    const final = WL.withSig(signed, mi, nacl.sign.detached(t1.msg, kp.secretKey));
    lnStep(3, 'done', 'signed by ' + WL.short(mint));
    at = 4; lnStep(4, 'on', 'sending');
    const s = await apiPost('send', { tx: WL.b64(final) }); lnStep(4, 'on', 'confirming · ' + WL.short(s.sig));
    await lnConfirm(s.sig); lnStep(4, 'done', 'confirmed · ' + WL.short(s.sig));
    lnMsg(`$${v.symbol} is live on pump.fun.`, true); lnLive(mint, s.sig, 'p'); lnBal();
  } catch (e) { lnStep(at, 'bad'); lnMsg(nice(e)); }
  finally { LN.busy = false; go.disabled = false; $('#lnCard').classList.remove('busy'); }
}
async function lnPairs() {
  const box = $('#lnPairs'), draw = () => {
    box.innerHTML = LN.pairs.map(p => `<button type="button" class="pchip${LN.pair === p.symbol ? ' on' : ''}" data-p="${esc(p.symbol)}">${p.icon ? `<img src="${esc(p.icon)}" alt="" referrerpolicy="no-referrer" data-ph="">` : ''}<b>${esc(p.symbol)}</b><span class="mono">${p.price == null ? '—' : '$' + (p.price >= 100 ? p.price.toFixed(2) : p.price.toPrecision(4))}</span>${p.change == null ? '' : `<em class="${p.change >= 0 ? 'up' : 'dn'}">${p.change >= 0 ? '+' : ''}${p.change.toFixed(2)}%</em>`}</button>`).join('');
  };
  try { LN.pairs = (await api({ a: 'pairs' })).rows || []; } catch { LN.pairs = ['SOL', 'SPYx', 'NVDAx', 'TSLAx', 'HOODx', 'MSTRx', 'AAPLx', 'QQQx'].map(symbol => ({ symbol })); }
  draw();
  box.onclick = e => { const b = e.target.closest('.pchip'); if (!b) return; LN.pair = LN.pair === b.dataset.p ? null : b.dataset.p; draw(); lnCard(); };
}
async function loadLaunches(force) {
  try { const j = await api(force ? { a: 'launches', f: Date.now() } : { a: 'launches' }); LN.rows = j.rows || []; }
  catch { $('#lnRows').innerHTML = '<div class="empty">Solana did not answer. The record shows here once it does.</div>'; return; }
  const rows = LN.rows; lnCard();
  $('#lnbN').textContent = rows.length ? `${rows.length} coin${rows.length > 1 ? 's' : ''} · read from Solana` : 'read from Solana';
  if (!rows.length) { $('#lnRows').innerHTML = '<div class="empty">No signed launches yet. A coin shows up here the moment its anon record lands on Solana.</div>'; return; }
  $('#lnRows').innerHTML = rows.map((r, i) => { const t = r.token || {}, hx = hexOf(r.anon); return `<div class="lnr" style="--d:${i * 50}ms">
    <span class="coin">${r.token ? icon(t) : '<span class="ph"></span>'}<span><b>${esc(t.name || WL.short(r.mint))}</b><small class="mono">${t.symbol ? '$' + esc(sym(t)) : 'not indexed yet'}</small></span></span>
    <span class="vpill mono">${esc(r.venue)}</span>
    <span class="lnr-a"><i data-k="${esc(r.anon)}"></i><span class="mono">${esc(anonLabel(hx))}</span></span>
    <span class="lnr-ok ${r.ok ? 'y' : 'p'}">${r.ok ? '✓ checked' : 'waiting for Jupiter'}</span>
    <span class="mono lnr-m">${usd(t.mcap)}</span>
    <span class="mono lnr-t">${r.time ? ago(Date.now() / 1000 - r.time) : '—'}</span>
    <a class="lnr-l" href="https://solscan.io/tx/${esc(r.sig || '')}" target="_blank" rel="noopener noreferrer">record ↗</a></div>`; }).join('');
  for (const el of $$('#lnRows .lnr-a i')) { try { el.innerHTML = await identSVG(WL.b58dec(el.dataset.k)); } catch { } }
}
async function lnClaim() {
  const mint = $('#lnMint').value.trim();
  if (!isB58(mint)) return lnMsg('Paste the coin\'s address.');
  if (!WL.W.account) { LN.openWallet(); return lnMsg('Connect the wallet that created the coin.'); }
  const b = $('#lnClaim'); b.disabled = true; lnMsg('Checking the coin…');
  try {
    const j = await api({ a: 'search', q: mint }), t = (j.rows || []).find(x => x.id === mint);
    if (!t) throw new Error('Jupiter does not list that coin yet. Try again in a minute.');
    if (t.dev !== WL.W.account.address) throw new Error('This wallet did not create that coin, so it cannot record it.');
    lnStep(2, 'on', 'waiting for your wallet'); const sig = await lnRecord(mint, /pump/i.test(t.lp || '') ? 'p' : 's');
    lnStep(2, 'done', 'recorded · ' + WL.short(sig)); lnMsg(`$${sym(t)} is on your anon record.`, true); loadLaunches(true);
  } catch (e) { lnMsg(nice(e)); lnStep(2, 'bad'); }
  finally { b.disabled = false; }
}
function launchUI() {
  lnSteps(); walletUI(); lnCard();
  api({ a: 'caps' }).then(c => { LN.caps = c; const st = $('#lnState'); st.textContent = c.blob ? 'ready' : 'launches paused'; st.classList.toggle('ok', !!c.blob); }).catch(() => { $('#lnState').textContent = 'offline'; });
  $('#lnTabs').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || LN.busy) return; LN.venue = b.dataset.v;
    $$('#lnTabs button').forEach(x => x.classList.toggle('on', x === b)); $$('#launch .vpane').forEach(p => { p.hidden = p.dataset.v !== LN.venue; });
    lnSteps(); lnCard(); lnMsg(''); if (LN.venue === 'stonk' && !LN.pairs.length) lnPairs();
    const shown = LN.live && (LN.live.venue === 'p') === (LN.venue === 'pump'); $('#lnLive').hidden = !shown; $('#lnCard').classList.toggle('done', !!shown);
  });
  ['#lnName', '#lnSym', '#lnDesc'].forEach(s => $(s).addEventListener('input', () => { lnCard(); const c = $('#lnCard'); c.classList.remove('tick'); void c.offsetWidth; c.classList.add('tick'); }));
  $('#lnImg').addEventListener('change', e => lnImg(e.target.files[0]));
  const drop = $('#lnDrop');
  ['dragenter', 'dragover'].forEach(n => drop.addEventListener(n, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(n => drop.addEventListener(n, () => drop.classList.remove('over')));
  drop.addEventListener('drop', e => { e.preventDefault(); lnImg(e.dataTransfer.files[0]); });
  $('#lnForm').addEventListener('submit', e => { e.preventDefault(); if (LN.venue === 'pump') launchPump(); });
  $('#lnCopy').addEventListener('click', async () => {
    const v = lnVals(); if (!v.name || !v.symbol) return lnMsg('Give it a name and a ticker first.');
    const text = [['Name', v.name], ['Ticker', v.symbol], ['Description', v.description], ['X', v.twitter], ['Telegram', v.telegram], ['Website', v.website], ['Pair', LN.pair]].filter(x => x[1]).map(x => `${x[0]}: ${x[1]}`).join('\n');
    try { await navigator.clipboard.writeText(text); lnStep(0, 'done', 'copied'); lnMsg('Details copied. Paste them on StonkFun.', true); } catch { prompt('Copy the details', text); }
  });
  $('#lnSave').addEventListener('click', () => {
    if (!LN.file) return lnMsg('Add an image first.');
    const a = document.createElement('a'); a.href = LN.url; a.download = `${(lnVals().symbol || 'coin').toLowerCase()}.${LN.file.type.split('/')[1].replace('jpeg', 'jpg')}`; document.body.appendChild(a); a.click(); a.remove();
  });
  $('#lnOpen').addEventListener('click', () => lnStep(1, 'on', 'opened StonkFun'));
  $('#lnClaim').addEventListener('click', lnClaim);
  loadLaunches(); setInterval(() => { if (!document.hidden) loadLaunches(); }, 30000);
  const idWait = setInterval(() => { if (myId) { lnCard(); clearInterval(idWait); } }, 300);
}

// ---------- page motion
function split(el) { const nodes = [...el.childNodes]; el.textContent = ''; let i = 0; for (const n of nodes) { const tgt = n.nodeType === 1 ? el.appendChild(n.cloneNode(false)) : el; const words = (n.textContent || '').split(/(\s+)/); for (const w of words) { if (!w) continue; if (/^\s+$/.test(w)) { tgt.appendChild(document.createTextNode(w)); continue; } const o = document.createElement('span'); o.className = 'w'; const s = document.createElement('span'); s.textContent = w; s.style.setProperty('--d', (i++ * 55) + 'ms'); o.appendChild(s); tgt.appendChild(o); } } }
function reveals() {
  $$('.split').forEach(split);
  for (const par of new Set($$('.rv').map(e => e.parentElement))) { const kids = [...par.children].filter(e => e.classList.contains('rv') && !(e.getAttribute('style') || '').includes('--d')); if (kids.length > 1) kids.forEach((e, i) => e.style.setProperty('--d', Math.min(i * 70, 490) + 'ms')); }
  const els = $$('.rv, .split, .bar');
  const show = e => { e.classList.add('vis'); if (e.classList.contains('bar')) { e.dataset.vis = 1; if (e.dataset.w) e.querySelector('u').style.width = Math.max(1.5, +e.dataset.w) + '%'; } };
  if (still || !('IntersectionObserver' in window)) { els.forEach(show); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { show(e.target); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: .06 });
  els.forEach(e => io.observe(e));
  const sweep = () => { const h = innerHeight; for (const e of els) if (!e.classList.contains('vis') && e.getBoundingClientRect().top < h * .95) show(e); };
  addEventListener('hashchange', () => setTimeout(sweep, 60)); setTimeout(sweep, 400);
  let t; addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(sweep, 120); }, { passive: true });
}
function navSpy() {
  const links = $$('#nav a'), secs = $$('section[id]');
  const on = () => {
    $('.top').classList.toggle('solid', scrollY > 20); let cur = null;
    for (const s of secs) if (s.getBoundingClientRect().top < innerHeight * .35) cur = s;
    const want = cur ? '#' + (cur.dataset.nav || cur.id) : null;
    links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === want));
    const h = document.documentElement; $('#prog').style.width = (scrollY / Math.max(1, h.scrollHeight - innerHeight) * 100).toFixed(2) + '%';
  };
  addEventListener('scroll', on, { passive: true }); on();
}
function how() {
  const steps = $$('.hs'); if (!steps.length) return;
  const act = el => { if (el.classList.contains('on')) return; steps.forEach(s => s.classList.toggle('on', s === el)); const t = $('#hvT'); t.classList.add('swap'); setTimeout(() => { $('#hvK').textContent = el.dataset.k; t.textContent = el.dataset.t; decode($('#hvD'), el.dataset.d, 500); t.classList.remove('swap'); }, 220); $('#hvBar').style.width = (steps.indexOf(el) + 1) * 25 + '%'; };
  act(steps[0]);
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) act(e.target); }, { rootMargin: '-45% 0px -45% 0px' });
  steps.forEach(s => io.observe(s));
}
let hz = null;
function hzSetup() {
  const sec = $('#hood'), track = $('#hzTrack'); if (!sec || !track) return;
  const size = () => { if (innerWidth <= 900 || still) { sec.style.height = ''; track.style.transform = ''; hz = null; return; } const dist = Math.max(0, track.scrollWidth - innerWidth + 40); sec.style.height = (innerHeight + dist) + 'px'; hz = { sec, track, dist }; hzTick(); };
  size(); addEventListener('resize', size);
}
function hzTick() {
  if (!hz) return; const r = hz.sec.getBoundingClientRect(), span = hz.sec.offsetHeight - innerHeight, k = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
  hz.track.style.transform = `translate3d(${(-k * hz.dist).toFixed(1)}px,0,0)`; $('#hzBar').style.width = (k * 100).toFixed(1) + '%';
  $$('.hz-card', hz.track).forEach(c => { const cr = c.getBoundingClientRect(); c.classList.toggle('on', cr.left < innerWidth * .86 && cr.right > innerWidth * .08); });
}
function heroMotion() {
  if (still) return; const mark = $('.mark'), hr = $('.hero-r'), hl = $('.hero-l');
  let px = 0, py = 0, raf = 0;
  const apply = () => { raf = 0; const y = Math.min(scrollY, innerHeight); hr.style.transform = `translate3d(${px * 10}px,${y * .12 + py * 8}px,0)`; hl.style.transform = `translate3d(0,${y * .06}px,0)`; hl.style.opacity = String(Math.max(0, 1 - y / (innerHeight * .9))); };
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(apply); }, { passive: true });
  if (!touch) $('.hero').addEventListener('pointermove', e => { px = e.clientX / innerWidth - .5; py = e.clientY / innerHeight - .5; if (!raf) raf = requestAnimationFrame(apply); });
}
function magnetic() {
  if (touch || still) return;
  $$('.btn.mag').forEach(b => { b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .18}px,${(e.clientY - r.top - r.height / 2) * .3}px)`; }); b.addEventListener('pointerleave', () => { b.style.transform = ''; }); });
}
function cardLight() {
  if (touch || still) return;
  document.addEventListener('pointermove', e => { const c = e.target.closest && e.target.closest('.card'); if (!c) return; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); }, { passive: true });
}

const safe = (n, f) => { try { f(); } catch (e) { console.error(n, e); } };
function boot() {
  safe('bg', background); safe('reveals', reveals); safe('nav', navSpy); safe('how', how); safe('board', boardUI); safe('lookup', lookupUI); safe('same', sameUI); safe('mint', mintUI);
  safe('light', cardLight); safe('mani', manifesto); safe('blind', blindScene); safe('net', netGraph); safe('expo', expoUI); safe('post', postUI); safe('deck', deck); safe('launch', launchUI); safe('tilt', tilt); safe('tps', tpsHover); sharedPost(); safe('reset', resetScene); safe('hz', hzSetup); safe('hero', heroMotion); safe('mag', magnetic);
  addEventListener('scroll', () => hzTick(), { passive: true });
  loadRecent(); setInterval(() => { if (!document.hidden) loadRecent(); }, 4000);
  safe('slot', slotLoop); loadChain(); loadPerf(); setInterval(() => { if (!document.hidden) loadPerf(); }, 60000); setInterval(() => { if (!document.hidden) loadChain(); }, 6000);
  safe('id', () => { anonId(); $('#idNew').addEventListener('click', () => anonId(true)); });
  setInterval(() => { if (!document.hidden && tab === 'trending') loadTrending(); }, 15000);
  setInterval(() => { if (!document.hidden) toastTick(); }, 3800);
  setInterval(() => { if (!document.hidden) { $$('#rows .row').forEach(r => { const t = allTok().find(x => x.id === r.dataset.id); if (t) r.children[1].textContent = age(t.created); }); } }, 1000);
  setTimeout(toastTick, 1500);
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
