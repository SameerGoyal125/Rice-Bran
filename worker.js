import { toNumber } from './lib/calc.js';

const DAYS = 30;
const MAX_ATTEMPTS = 10;
const WINDOW = 15 * 60;

const num = (required) => ({ num: true, required });
const text = (required) => ({ required });
const date = { required: true, date: true };
const party_id = num(true);

// Whitelist: only these tables and columns can ever reach SQL.
const TABLES = {
  parties: { name: text(true) },
  sales: {
    party_id, date, lot_no: text(), bags: num(true), weight: num(true), bag_kg: num(true),
    lab_name: text(), retest_oil: num(), oil: num(), rate: num(), bag_rate: num(true),
    ffa: text(), ffa_cut: num(),
  },
  payments: { party_id, date, particular: text(), amount: num(true) },
};

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const fail = (error, status = 400) => json({ error }, status);

async function hmac(env, msg) {
  // Password is part of the key, so changing it signs out every device.
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(`${env.SESSION_SECRET}\n${env.APP_PASSWORD}`),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Comparing HMACs rather than the raw values leaks nothing useful through timing.
const same = async (env, a, b) => (await hmac(env, `cmp:${a}`)) === (await hmac(env, `cmp:${b}`));

const cookie = (value, maxAge) =>
  `session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

async function login(request, env, body) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const now = Math.floor(Date.now() / 1000);
  const { n } = await env.DB.prepare(
    `INSERT INTO login_attempts (ip, n, since) VALUES (?1, 1, ?2)
     ON CONFLICT(ip) DO UPDATE SET
       n = CASE WHEN since < ?3 THEN 1 ELSE n + 1 END,
       since = CASE WHEN since < ?3 THEN ?2 ELSE since END
     RETURNING n`,
  ).bind(ip, now, now - WINDOW).first();
  if (n > MAX_ATTEMPTS) return fail('Too many attempts. Try again in 15 minutes.', 429);

  const userOk = await same(env, String(body.user ?? '').trim(), env.APP_USER);
  const passOk = await same(env, String(body.password ?? ''), env.APP_PASSWORD);
  if (!userOk || !passOk) return fail('Wrong username or password', 401);

  await env.DB.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run();
  const exp = now + DAYS * 86400;
  const token = `${exp}.${await hmac(env, `session:${exp}`)}`;
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(token, DAYS * 86400) });
}

async function signedIn(request, env) {
  const token = /(?:^|;\s*)session=(\d+)\.([0-9a-f]+)/.exec(request.headers.get('Cookie') || '');
  return !!token && Number(token[1]) > Date.now() / 1000
    && same(env, token[2], await hmac(env, `session:${token[1]}`));
}

function clean(spec, body) {
  const out = {};
  for (const [key, rule] of Object.entries(spec)) {
    const value = String(body[key] ?? '').trim().replace(/\s+/g, ' ');
    const label = key.replaceAll('_', ' ');
    if (!value) {
      if (rule.required) throw new Error(`${label} is required`);
      out[key] = null;
    } else if (rule.num) {
      out[key] = toNumber(value);
      if (!Number.isFinite(out[key]) || out[key] < 0) throw new Error(`${label} must be a number`);
    } else if (rule.date) {
      const d = new Date(`${value}T00:00:00Z`);
      if (Number.isNaN(+d) || d.toISOString().slice(0, 10) !== value || !value.startsWith('20')) throw new Error(`${label} is not valid`);
      out[key] = value;
    } else {
      if (value.length > 200) throw new Error(`${label} is too long`);
      out[key] = value;
    }
  }
  return out;
}

async function handle(request, env) {
  if (!env.APP_USER || !env.APP_PASSWORD || !env.SESSION_SECRET)
    return fail('Server is missing APP_USER, APP_PASSWORD or SESSION_SECRET', 500);

  const [resource, id] = new URL(request.url).pathname.replace(/^\/api\//, '').split('/');
  const { method } = request;
  let body = {};
  if (method === 'POST' || method === 'PUT') {
    body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return fail('Bad request');
  }

  if (resource === 'login' && method === 'POST') return login(request, env, body);
  if (resource === 'logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
  if (!(await signedIn(request, env))) return fail('Please sign in', 401);

  if (resource === 'data' && method === 'GET') {
    // ponytail: loads the whole ledger at once; add a financial-year filter past ~10k rows
    const [parties, sales, payments] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM parties ORDER BY name'),
      env.DB.prepare('SELECT * FROM sales ORDER BY date, id'),
      env.DB.prepare('SELECT * FROM payments ORDER BY date, id'),
    ]);
    return json({ parties: parties.results, sales: sales.results, payments: payments.results });
  }

  if (!Object.hasOwn(TABLES, resource ?? '')) return fail('Not found', 404);
  try {
    let result;
    if (method === 'DELETE' && id) {
      result = await env.DB.prepare(`DELETE FROM ${resource} WHERE id = ?`).bind(id).run();
    } else if ((method === 'POST' && !id) || (method === 'PUT' && id)) {
      const row = clean(TABLES[resource], body);
      const cols = Object.keys(row);
      const sql = id
        ? `UPDATE ${resource} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`
        : `INSERT INTO ${resource} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      result = await env.DB.prepare(sql).bind(...Object.values(row), ...(id ? [id] : [])).run();
    } else return fail('Not allowed', 405);
    if (!result.meta.changes) return fail('Entry not found. It may have been deleted.', 404);
    return json({ ok: true, id: result.meta.last_row_id });
  } catch (e) {
    const msg = String(e.message);
    if (msg.includes('UNIQUE')) return fail('A party with this name already exists', 409);
    if (msg.includes('FOREIGN KEY'))
      return fail(method === 'DELETE' ? 'Delete this party’s sales and payments first' : 'Party not found', 409);
    if (msg.includes('D1_') || msg.includes('SQLITE')) {
      console.error(e);
      return fail('Could not save. Please try again.', 500);
    }
    return fail(msg);
  }
}

// Only /api/* reaches this Worker; the built Next.js site is served from ./out (see wrangler.toml).
export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      console.error(e);
      return fail('Something went wrong. Please try again.', 500);
    }
  },
};
