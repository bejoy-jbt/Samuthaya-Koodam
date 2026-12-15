const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SESSION_COOKIE = 'sk_admin';
const SESSION_DURATION_SECONDS = 8 * 60 * 60;
const galleryDirectory = path.join(process.cwd(), 'assets', 'gallery');

function send(res, status, payload, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(JSON.stringify(payload));
}

function getConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase is not configured. Add SUPABASE_URL and SUPABASE_SECRET_KEY.');
  return { url: url.replace(/\/$/, ''), key, isSecretKey: key.startsWith('sb_secret_') };
}

async function database(pathname, options = {}) {
  const { url, key, isSecretKey } = getConfig();
  const response = await fetch(`${url}/rest/v1/${pathname}`, {
    ...options,
    headers: {
      apikey: key,
      ...(isSecretKey ? {} : { Authorization: `Bearer ${key}` }),
      'Content-Type': 'application/json',
      ...options.headers
    }
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  return { response, data };
}

function getBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return {};
}

function safeEqual(left, right) {
  const a = crypto.createHash('sha256').update(String(left)).digest();
  const b = crypto.createHash('sha256').update(String(right)).digest();
  return crypto.timingSafeEqual(a, b);
}

function signature(value) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is not configured.');
  return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function isAdmin(req) {
  const raw = (req.headers.cookie || '').split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  if (!raw) return false;
  const [expiry, supplied] = raw.split('.');
  if (!expiry || !supplied || !/^\d+$/.test(expiry) || Number(expiry) < Math.floor(Date.now() / 1000)) return false;
  try { return safeEqual(supplied, signature(expiry)); } catch { return false; }
}

function sessionCookie(req) {
  const expiry = String(Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS);
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  return `${SESSION_COOKIE}=${expiry}.${signature(expiry)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DURATION_SECONDS}${secure}`;
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function todayInKolkata() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function validPhone(value) {
  if (typeof value !== 'string' || !/^\+?[0-9().\-\s]{7,24}$/.test(value.trim())) return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function clean(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function normalizeEventType(value) {
  const normalized = clean(value, 40).toLowerCase().replace(/[\s-]+/g, '_');
  if (['goat_feast', 'கிடா_விருந்து'].includes(normalized)) return 'goat_feast';
  return normalized;
}

function normalizeBooking(row) {
  return {
    id: row.id,
    date: row.event_date,
    name: row.name,
    phone: row.phone,
    eventType: row.event_type,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function handler(req, res) {
  const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  try {
    if (pathname === '/api/gallery' && req.method === 'GET') {
      const photos = fs.readdirSync(galleryDirectory)
        .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
        .sort()
        .map((name) => `/assets/gallery/${encodeURIComponent(name)}`);
      return send(res, 200, photos, { 'Cache-Control': 'public, max-age=3600' });
    }

    if (pathname === '/api/availability' && req.method === 'GET') {
      const month = url.searchParams.get('month') || '';
      if (!/^\d{4}-\d{2}$/.test(month)) return send(res, 400, { error: 'Choose a valid month.' });
      const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
      const query = `select=event_date,status&event_date=gte.${month}-01&event_date=lte.${month}-${String(lastDay).padStart(2, '0')}&status=neq.cancelled`;
      const { response, data } = await database(`bookings?${query}`);
      if (!response.ok) return send(res, 502, { error: 'Could not load date availability.' });
      return send(res, 200, { month, reservedDates: data.map((row) => row.event_date), today: todayInKolkata() });
    }

    if (pathname === '/api/bookings' && req.method === 'POST') {
      const body = getBody(req);
      if (!body) return send(res, 400, { error: 'Invalid request.' });
      const booking = {
        event_date: body.date,
        name: clean(body.name, 120),
        phone: clean(body.phone, 24),
        event_type: normalizeEventType(body.eventType ?? body.event_type),
        description: clean(body.description, 2000),
        status: 'reserved'
      };
      if (!booking.name) return send(res, 400, { error: 'Enter your name.' });
      if (!validPhone(booking.phone)) return send(res, 400, { error: 'Enter a valid phone number.' });
      if (!['wedding', 'reception', 'family', 'cultural', 'corporate', 'goat_feast', 'other'].includes(booking.event_type)) return send(res, 400, { error: 'Choose an event type.' });
      if (!booking.description) return send(res, 400, { error: 'Add a short description of your event.' });
      if (!isValidDate(booking.event_date) || booking.event_date < todayInKolkata()) return send(res, 400, { error: 'Choose a valid date today or later.' });
      const { response, data } = await database('bookings', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(booking)
      });
      if (response.status === 409 || data?.code === '23505') return send(res, 409, { error: 'That date has already been reserved. Please choose another date.' });
      if (!response.ok) return send(res, 502, { error: 'Could not save your booking. Please try again.' });
      return send(res, 201, { booking: normalizeBooking(data[0]), message: 'Your date is reserved while the admin reviews your request.' });
    }

    if (pathname === '/api/admin/status' && req.method === 'GET') {
      return send(res, 200, { configured: Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD && process.env.SESSION_SECRET) });
    }

    if (pathname === '/api/admin/login' && req.method === 'POST') {
      if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || !process.env.SESSION_SECRET) {
        return send(res, 503, { error: 'Admin login is not configured. Set ADMIN_USERNAME, ADMIN_PASSWORD, and SESSION_SECRET.' });
      }
      const body = getBody(req);
      if (!body || !safeEqual(clean(body.username, 120), process.env.ADMIN_USERNAME) || !safeEqual(typeof body.password === 'string' ? body.password : '', process.env.ADMIN_PASSWORD)) {
        return send(res, 401, { error: 'Username or password is incorrect.' });
      }
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req) });
    }

    if (pathname === '/api/admin/logout' && req.method === 'POST') {
      return send(res, 200, { ok: true }, { 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });
    }

    if (pathname.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return send(res, 401, { error: 'Please sign in as an admin.' });
      if (pathname === '/api/admin/bookings' && req.method === 'GET') {
        const { response, data } = await database('bookings?select=*&order=created_at.desc');
        if (!response.ok) return send(res, 502, { error: 'Could not load bookings.' });
        return send(res, 200, { bookings: data.map(normalizeBooking) });
      }
      const match = pathname.match(/^\/api\/admin\/bookings\/([0-9a-f-]+)$/i);
      if ((match || (pathname === '/api/admin/bookings' && req.method === 'PATCH')) && req.method === 'PATCH') {
        const body = getBody(req);
        if (!body || !['confirmed', 'cancelled'].includes(body.status)) return send(res, 400, { error: 'Choose Confirm or Cancel.' });
        const bookingId = match?.[1] || body.id;
        if (typeof bookingId !== 'string' || !/^[0-9a-f-]{36}$/i.test(bookingId)) return send(res, 400, { error: 'Choose a valid booking.' });
        const { response, data } = await database(`bookings?id=eq.${bookingId}&status=neq.cancelled`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ status: body.status, updated_at: new Date().toISOString() })
        });
        if (!response.ok) return send(res, 502, { error: 'Could not update this booking.' });
        if (!data?.length) return send(res, 404, { error: 'Booking not found or already cancelled.' });
        return send(res, 200, { booking: normalizeBooking(data[0]) });
      }
    }
    return send(res, 404, { error: 'API endpoint not found.' });
  } catch (error) {
    console.error('API request failed:', error);
    return send(res, 500, { error: 'Something went wrong. Check the Vercel function logs and configuration.' });
  }
}

module.exports = handler;
