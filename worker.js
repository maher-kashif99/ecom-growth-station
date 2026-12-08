/*
 * Ecom Growth Station - Cloudflare Worker
 *
 * Serves the static site through the ASSETS binding and handles the four
 * public lead forms at POST /api/submit:
 *   1. verifies the Cloudflare Turnstile token server-side
 *   2. validates and length-limits the fields
 *   3. inserts the enquiry into Supabase
 */

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const ALLOWED_TYPES = new Set(['contact', 'hire', 'academy', 'join']);
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 6;

// Best-effort per-isolate rate limit. Turnstile is the primary bot gate.
const rateHits = new Map();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function rateLimited(ip) {
  if (!ip) return false;
  const now = Date.now();
  const recent = (rateHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    rateHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateHits.set(ip, recent);
  // Keep the map from growing without bound in long-lived isolates.
  if (rateHits.size > 1000) {
    for (const [key, times] of rateHits) {
      if (!times.some((t) => now - t < RATE_WINDOW_MS)) rateHits.delete(key);
    }
  }
  return false;
}

async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) {
    console.error('TURNSTILE_SECRET is not configured');
    return false;
  }
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);

  const res = await fetch(TURNSTILE_VERIFY_URL, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) return false;
  const outcome = await res.json();
  if (!outcome.success) {
    console.warn('Turnstile rejected a token:', outcome['error-codes'] || 'unknown');
  }
  return outcome.success === true;
}

async function saveSubmission(env, row) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    console.error('Supabase environment variables are not configured');
    return false;
  }
  const res = await fetch(env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/submissions', {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + env.SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify(row),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) {
    console.error('Supabase insert failed with status', res.status);
    return false;
  }
  return true;
}

async function handleSubmit(request, env) {
  if (!request.headers.get('Content-Type')?.includes('application/json')) {
    return json({ error: 'validation' }, 415);
  }
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > 20000) return json({ error: 'validation' }, 413);

  let raw;
  try {
    raw = await request.text();
  } catch (e) {
    return json({ error: 'validation' }, 400);
  }
  if (raw.length > 20000) return json({ error: 'validation' }, 413);

  let body;
  try {
    body = JSON.parse(raw);
  } catch (e) {
    return json({ error: 'validation' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ error: 'validation' }, 400);
  }

  // Honeypot: report success to bots without storing anything.
  if (clean(body.website, 200)) return json({ ok: true });

  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (rateLimited(ip)) return json({ error: 'rate' }, 429);

  const type = clean(body.form_type, 40);
  const name = clean(body.name, 200);
  const email = clean(body.email, 320);
  const service = clean(body.service, 200);
  const message = clean(body.message, 5000);
  const token = clean(body.token, 2048);

  if (!ALLOWED_TYPES.has(type) || !name || !validEmail(email)) {
    return json({ error: 'validation' }, 400);
  }
  if (!token) return json({ error: 'captcha' }, 400);
  if (!(await verifyTurnstile(env, token, ip))) return json({ error: 'captcha' }, 400);

  const details = {};
  if (body.details && typeof body.details === 'object') {
    for (const [key, value] of Object.entries(body.details).slice(0, 25)) {
      if (key === 'token' || key === 'website' || key === 'cf-turnstile-response') continue;
      const text = clean(value, 5000);
      if (text) details[clean(key, 60)] = text;
    }
  }

  const row = {
    form_type: type,
    name,
    email,
    service: service || null,
    message: message || null,
    details
  };

  if (!(await saveSubmission(env, row))) return json({ error: 'storage' }, 502);
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/submit') {
      if (request.method !== 'POST') {
        return json({ error: 'method' }, 405);
      }
      try {
        return await handleSubmit(request, env);
      } catch (e) {
        console.error('Unhandled form error:', e && e.message);
        return json({ error: 'server' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
