import { recoverMessageAddress } from 'viem';
import html from '../observer/index.html';
import client from './contributions.js.txt';
import style from './contributions.css';
import { targetExists } from './targets.js';
import { handleMcp } from './review.js';
import { publicAssets } from './assets.js';

const minute = 60_000;
const maxImage = 5 * 1024 * 1024;
const sessionDuration = 7 * 24 * 60 * minute;
const cookieName = '__Host-grow_session';
const addressPattern = /^0x[0-9a-f]{40}$/i;
const imageTypes = ['image/png', 'image/jpeg', 'image/webp'];

const secureHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
};

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

function reject(status, code) {
  throw new RequestError(status, code);
}

function json(value, status = 200, headers = {}) {
  return Response.json(value, { status, headers: { ...secureHeaders, 'Cache-Control': 'no-store', ...headers } });
}

async function jsonInput(request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) reject(415, 'invalid_request');
  const raw = await request.text();
  if (raw.length > 12_000) reject(413, 'too_large');
  let value;
  try { value = JSON.parse(raw); } catch { reject(400, 'invalid_request'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) reject(400, 'invalid_request');
  return value;
}

function walletCookie(token, age) {
  return cookieName + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + age;
}

async function hash(token) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function session(request, env) {
  const token = request.headers.get('Cookie')?.split(';').map(item => item.trim())
    .find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  if (!token || !/^[a-f0-9-]{72}$/.test(token)) return null;
  const tokenHash = await hash(token);
  return env.DB.prepare(
    'SELECT s.wallet, s.token_hash, p.name, p.email FROM sessions s LEFT JOIN profiles p ON p.wallet = s.wallet WHERE s.token_hash = ? AND s.expires_at > ?',
  ).bind(tokenHash, Date.now()).first();
}

function requireSession(user) {
  if (!user) reject(401, 'login_required');
}

function signMessage(host, wallet, nonce, expiry) {
  return [
    host + ' solicita a confirmação de sua carteira EVM:',
    wallet,
    '',
    'Observatório Growecosystems — entrar para contribuir.',
    'Esta assinatura não autoriza transações nem transfere ativos.',
    '',
    'URI: https://' + host,
    'Nonce: ' + nonce,
    'Expiration Time: ' + new Date(expiry).toISOString(),
  ].join('\n');
}

async function challenge(request, env, url) {
  const { wallet } = await jsonInput(request);
  if (typeof wallet !== 'string' || !addressPattern.test(wallet)) reject(400, 'invalid_wallet');
  const address = wallet.toLowerCase();
  const nonce = crypto.randomUUID().replaceAll('-', '');
  const now = Date.now();
  const expiry = now + 5 * minute;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM wallet_challenges WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO wallet_challenges (nonce, wallet, expires_at) VALUES (?, ?, ?)').bind(nonce, address, expiry),
  ]);
  return json({ nonce, message: signMessage(url.host, address, nonce, expiry) });
}

async function verify(request, env, url) {
  const { nonce, signature } = await jsonInput(request);
  if (typeof nonce !== 'string' || !/^[a-f0-9]{32}$/.test(nonce) ||
      typeof signature !== 'string' || !/^0x[0-9a-f]{130}$/i.test(signature)) reject(400, 'invalid_signature');
  const row = await env.DB.prepare('SELECT wallet, expires_at FROM wallet_challenges WHERE nonce = ? AND expires_at > ?')
    .bind(nonce, Date.now()).first();
  if (!row) reject(401, 'challenge_expired');
  let signer;
  try {
    signer = await recoverMessageAddress({ message: signMessage(url.host, row.wallet, nonce, row.expires_at), signature });
  } catch {
    reject(401, 'invalid_signature');
  }
  if (signer.toLowerCase() !== row.wallet) reject(401, 'invalid_signature');
  const token = crypto.randomUUID() + crypto.randomUUID();
  const now = Date.now();
  const outcome = await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token_hash, wallet, expires_at) SELECT ?, wallet, ? FROM wallet_challenges WHERE nonce = ? AND expires_at > ?')
      .bind(await hash(token), now + sessionDuration, nonce, now),
    env.DB.prepare('DELETE FROM wallet_challenges WHERE nonce = ?').bind(nonce),
  ]);
  if (outcome[1].meta.changes !== 1) reject(401, 'challenge_expired');
  return json({ signedIn: true }, 200, { 'Set-Cookie': walletCookie(token, sessionDuration / 1000) });
}

async function saveProfile(request, env, user) {
  requireSession(user);
  const { name, email } = await jsonInput(request);
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim() : '';
  if (!cleanName || cleanName.length > 100 || /[\u0000-\u001f]/.test(cleanName) ||
      cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) reject(400, 'invalid_profile');
  await env.DB.prepare(
    'INSERT INTO profiles (wallet, name, email, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(wallet) DO UPDATE SET name = excluded.name, email = excluded.email, updated_at = excluded.updated_at',
  ).bind(user.wallet, cleanName, cleanEmail, Date.now()).run();
  return json({ name: cleanName, email: cleanEmail });
}

function evidenceLinks(raw) {
  const lines = String(raw ?? '').trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length > 5) reject(400, 'invalid_links');
  return [...new Set(lines.map(line => {
    if (line.length > 2048) reject(400, 'invalid_links');
    let link;
    try { link = new URL(line); } catch { reject(400, 'invalid_links'); }
    if (!['https:', 'http:'].includes(link.protocol) || link.username || link.password) reject(400, 'invalid_links');
    return link.href;
  }))];
}

async function validateImage(file) {
  if (!file?.size) return null;
  if (typeof file.arrayBuffer !== 'function' || file.size > maxImage || !imageTypes.includes(file.type)) reject(400, 'invalid_image');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const signature = [...bytes.slice(0, 12)];
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => signature[index] === byte);
  const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
  const webp = String.fromCharCode(...signature.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...signature.slice(8, 12)) === 'WEBP';
  if ((file.type === 'image/png' && !png) || (file.type === 'image/jpeg' && !jpeg) ||
      (file.type === 'image/webp' && !webp)) reject(400, 'invalid_image');
  return bytes;
}

async function submit(request, env, user) {
  requireSession(user);
  if (!user.name) reject(409, 'profile_required');
  if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data;')) reject(415, 'invalid_request');
  if (Number(request.headers.get('Content-Length')) > maxImage + 32_768) reject(413, 'too_large');
  // Bound the body even when the client omits Content-Length.
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxImage + 32_768) {
      await reader.cancel();
      reject(413, 'too_large');
    }
    chunks.push(value);
  }
  let fields;
  try {
    fields = await new Response(new Blob(chunks), { headers: { 'Content-Type': request.headers.get('Content-Type') } }).formData();
  } catch {
    reject(400, 'invalid_request');
  }
  const page = fields.get('page');
  const section = fields.get('section');
  if (typeof page !== 'string' || typeof section !== 'string' || !targetExists(page, section)) reject(400, 'invalid_target');
  const body = typeof fields.get('body') === 'string' ? fields.get('body').trim() : '';
  const links = evidenceLinks(fields.get('links'));
  const image = fields.get('image');
  const imageBytes = await validateImage(image);
  if (body.length > 4000 || (!body && !links.length && !imageBytes)) reject(400, 'invalid_contribution');
  const now = Date.now();
  const id = crypto.randomUUID();
  const imageKey = 'submissions/' + id;
  const imageType = imageBytes ? image.type : null;
  if (imageBytes) await env.EVIDENCE.put(imageKey, imageBytes, { httpMetadata: { contentType: imageType } });
  try {
    const result = await env.DB.prepare(
      'INSERT INTO contributions (id, wallet, page_id, section_id, body, links, image_type, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM contributions WHERE wallet = ? AND created_at >= ?) < 10',
    ).bind(id, user.wallet, page, section, body, JSON.stringify(links), imageType, now, user.wallet, now - 60 * minute).run();
    if (!result.meta.changes) reject(429, 'too_many_contributions');
  } catch (error) {
    if (imageBytes) await env.EVIDENCE.delete(imageKey);
    throw error;
  }
  return json({ id, state: 'pending' }, 201);
}

async function route(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  if (pathname === '/mcp' && request.method === 'POST') return handleMcp(request, env);
  if (request.method === 'GET') {
    if (pathname === '/') return new Response(html, { headers: { ...secureHeaders, 'Content-Type': 'text/html; charset=utf-8' } });
    if (pathname === '/contributions.js') return new Response(client, { headers: { ...secureHeaders, 'Content-Type': 'text/javascript; charset=utf-8' } });
    if (pathname === '/contributions.css') return new Response(style, { headers: { ...secureHeaders, 'Content-Type': 'text/css; charset=utf-8' } });
    const asset = publicAssets.get(pathname);
    if (asset) {
      const [body, contentType] = asset;
      return new Response(body, { headers: { ...secureHeaders, 'Content-Type': contentType, 'Cache-Control': 'public, max-age=86400' } });
    }
    if (pathname === '/api/me') {
      const user = await session(request, env);
      return json({ wallet: user?.wallet ?? null, profile: user?.name ? { name: user.name, email: user.email } : null });
    }
  }
  if (request.method === 'POST' && pathname.startsWith('/api/')) {
    if (request.headers.get('Origin') !== url.origin) reject(403, 'invalid_origin');
    if (pathname === '/api/challenge') return challenge(request, env, url);
    if (pathname === '/api/verify') return verify(request, env, url);
    const user = await session(request, env);
    if (pathname === '/api/profile') return saveProfile(request, env, user);
    if (pathname === '/api/contributions') return submit(request, env, user);
    if (pathname === '/api/logout') {
      if (user) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(user.token_hash).run();
      return json({}, 200, { 'Set-Cookie': walletCookie('', 0) });
    }
  }
  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.error('Observer request failed', error?.name, new URL(request.url).pathname);
      return json({ error: 'server_error' }, 500);
    }
  },
};

