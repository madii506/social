// RSA blind signatures with BigInt: the issuer signs a key it never sees.
// Same idea as RFC 9474 (blind RSA) with a full-domain hash; keys come from WebCrypto.
const enc = new TextEncoder();
const b64uToBig = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')); let h = ''; for (let i = 0; i < b.length; i++) h += b.charCodeAt(i).toString(16).padStart(2, '0'); return BigInt('0x' + h); };
export const hex = x => typeof x === 'bigint' ? x.toString(16) : [...x].map(b => b.toString(16).padStart(2, '0')).join('');
const bytesToBig = u => BigInt('0x' + (hex(u) || '0'));
export function modPow(b, e, m) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; e >>= 1n; b = b * b % m; } return r; }
function egcd(a, b) { let [x0, x1, y0, y1] = [1n, 0n, 0n, 1n]; while (b) { const q = a / b; [a, b] = [b, a % b]; [x0, x1] = [x1, x0 - q * x1]; [y0, y1] = [y1, y0 - q * y1]; } return [a, x0, y0]; }
export function modInv(a, m) { const [g, x] = egcd(((a % m) + m) % m, m); if (g !== 1n) throw new Error('not invertible'); return ((x % m) + m) % m; }
const bitLen = n => n.toString(2).length;

// the issuer: a 2048-bit RSA key made by this browser's WebCrypto
export async function newIssuer() {
  const kp = await crypto.subtle.generateKey({ name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const j = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { n: b64uToBig(j.n), e: b64uToBig(j.e), d: b64uToBig(j.d) };
}
// full-domain hash: SHA-256 counter blocks stretched to the modulus size, reduced mod n
export async function fdh(msg, n) {
  const len = Math.ceil(bitLen(n) / 8); const out = new Uint8Array(len + 32); let off = 0, c = 0;
  while (off < out.length) { const blk = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...msg, c >> 24 & 255, c >> 16 & 255, c >> 8 & 255, c & 255]))); out.set(blk.subarray(0, Math.min(32, out.length - off)), off); off += 32; c++; }
  return bytesToBig(out.subarray(0, len)) % n;
}
function randBelow(n) { const len = Math.ceil(bitLen(n) / 8); for (;;) { const r = bytesToBig(crypto.getRandomValues(new Uint8Array(len))) % n; if (r > 1n && egcd(r, n)[0] === 1n) return r; } }
export function blind(m, { n, e }) { const r = randBelow(n); return { blinded: m * modPow(r, e, n) % n, r }; }
export const signBlinded = (b, { n, d }) => modPow(b, d, n);
export const unblind = (s, r, { n }) => s * modInv(r, n) % n;
export const verify = (s, m, { n, e }) => modPow(s, e, n) === m;
export const msgBytes = s => enc.encode(s);
