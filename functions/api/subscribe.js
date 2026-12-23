/**
 * POST /api/subscribe   { email, token }
 *
 * Adds an address to the Kit form, with safeguards against subscription
 * bombing (bots submitting other people's addresses):
 *
 *   1. Turnstile: every request needs a fresh, single-use token, so posting
 *      straight to this endpoint without the page doesn't work.
 *   2. Address checks: format, and that the domain exists and takes mail.
 *   3. Double opt-in: Kit marks API-created subscribers as confirmed unless
 *      told otherwise. We create them as "inactive", then add them to the
 *      form, whose confirmation email activates them.
 *
 * Secrets (Cloudflare Pages settings, or .dev.vars locally):
 *   TURNSTILE_SECRET_KEY   from the Turnstile widget
 *   KIT_V4_API_KEY         a V4 key; the old V3 key is a different credential
 */

const KIT_FORM_ID = '8080123';
const KIT_API = 'https://api.kit.com/v4';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const EMAIL_RE = /^[^\s@<>(),;:"\\[\]]{1,64}@(?:[^\s@.<>(),;:"\\[\]]{1,63}\.)+[^\s@.<>(),;:"\\[\]]{2,63}$/;

export async function onRequestPost({ request, env }) {
  // Fail closed: never accept signups with the bot check unconfigured.
  if (!env.TURNSTILE_SECRET_KEY || !env.KIT_V4_API_KEY) {
    console.error('subscribe: missing TURNSTILE_SECRET_KEY or KIT_V4_API_KEY');
    return json({ error: 'Server configuration error' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }

  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const token = typeof body?.token === 'string' ? body.token : '';

  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return json({ error: 'Please enter a valid email address.' }, 400);
  }
  if (!token || token.length > 2048) {
    return json({ error: 'Bot check failed. Please try again.' }, 403);
  }

  try {
    if (!(await passesTurnstile(token, request, env))) {
      return json({ error: 'Bot check failed. Please try again.' }, 403);
    }
    if (!(await domainAcceptsMail(email.split('@')[1]))) {
      return json({ error: 'That email domain can\u2019t receive mail. Check for a typo.' }, 400);
    }

    // Order matters: the subscriber must exist, as inactive, before being
    // added to the form. For an existing address Kit leaves the state alone.
    await kit('/subscribers', { email_address: email, state: 'inactive' }, env);
    await kit(`/forms/${KIT_FORM_ID}/subscribers`, { email_address: email }, env);
  } catch (err) {
    console.error('subscribe:', err.message);
    return json({ error: 'Subscription failed' }, 502);
  }

  return json({ ok: true }, 200);
}

async function passesTurnstile(token, request, env) {
  const res = await fetch(SITEVERIFY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret: env.TURNSTILE_SECRET_KEY,
      response: token,
      remoteip: request.headers.get('CF-Connecting-IP') || undefined,
    }),
  });
  const result = await res.json();
  if (!result.success) {
    console.warn('subscribe: turnstile rejected', result['error-codes']);
  }
  return result.success === true;
}

/**
 * False only when DNS says so definitively: the domain doesn't exist, or it
 * publishes a "null MX" (RFC 7505). A failed lookup lets the signup through,
 * since the confirmation email is the real test of an address.
 */
async function domainAcceptsMail(domain) {
  try {
    const res = await fetch(
      `https://cloudflare-dns.com/dns-query?type=MX&name=${encodeURIComponent(domain)}`,
      { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(2000) }
    );
    if (!res.ok) return true;
    const dns = await res.json();
    if (dns.Status === 3) return false; // NXDOMAIN
    const mx = (dns.Answer || []).filter((a) => a.type === 15);
    return !(mx.length === 1 && /^\d+\s+\.$/.test(mx[0].data.trim()));
  } catch {
    return true;
  }
}

async function kit(path, payload, env) {
  const res = await fetch(KIT_API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Kit-Api-Key': env.KIT_V4_API_KEY },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Kit ${path} responded ${res.status}`);
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
