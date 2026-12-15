const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = __dirname;
const galleryDir = path.join(root, 'assets', 'gallery');
const dataDir = path.join(root, 'data');
const bookingsFile = path.join(dataDir, 'bookings.json');
const sessions = new Map();
const loginAttempts = new Map();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 16 * 1024;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(bookingsFile)) fs.writeFileSync(bookingsFile, '[]\n', { flag: 'wx' });

function json(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
}

function readBookings() {
  try {
    const value = JSON.parse(fs.readFileSync(bookingsFile, 'utf8'));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeBookings(bookings) {
  const temporary = `${bookingsFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(bookings, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, bookingsFile);
}

function todayInKolkata() {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isValidBookingDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value >= todayInKolkata();
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((item) => {
    const separator = item.indexOf('=');
    if (separator < 0) return ['', ''];
    return [item.slice(0, separator).trim(), decodeURIComponent(item.slice(separator + 1).trim())];
  }).filter(([key]) => key));
}

function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

function timingSafeTextEqual(left, right) {
  const leftHash = crypto.createHash('sha256').update(left).digest();
  const rightHash = crypto.createHash('sha256').update(right).digest();
  return crypto.timingSafeEqual(leftHash, rightHash);
}

function newSessionCookie() {
  const id = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + SESSION_DURATION_MS;
  sessions.set(id, expiresAt);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `sk_admin=${id}.${sign(id)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DURATION_MS / 1000}${secure}`;
}

function getAdminSession(req) {
  const raw = parseCookies(req).sk_admin;
  if (!raw) return false;
  const [id, signature] = raw.split('.');
  if (!id || !signature) return false;
  const expected = sign(id);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return false;
  const expiresAt = sessions.get(id);
  if (!expiresAt || expiresAt < Date.now()) {
    sessions.delete(id);
    return false;
  }
  return id;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body is too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function cleanText(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function normalizeEventType(value) {
  const normalized = cleanText(value, 40).toLowerCase().replace(/[\s-]+/g, '_');
  if (['goat_feast', 'கிடா_விருந்து'].includes(normalized)) return 'goat_feast';
  return normalized;
}

function validPhone(value) {
  if (typeof value !== 'string' || !/^\+?[0-9().\-\s]{7,24}$/.test(value.trim())) return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function activeBookingFor(date, exceptId = '') {
  return readBookings().find((booking) => booking.date === date && booking.status !== 'cancelled' && booking.id !== exceptId);
}

function makeBooking(body) {
  const name = cleanText(body.name, 120);
  const phone = cleanText(body.phone, 24);
  const eventType = normalizeEventType(body.eventType ?? body.event_type);
  const description = cleanText(body.description, 2000);
  if (!name) return { error: 'Enter your name.' };
  if (!validPhone(phone)) return { error: 'Enter a valid phone number.' };
  if (!['wedding', 'reception', 'family', 'cultural', 'corporate', 'goat_feast', 'other'].includes(eventType)) return { error: 'Choose an event type.' };
  if (!description) return { error: 'Add a short description of your event.' };
  if (!isValidBookingDate(body.date)) return { error: 'Choose a valid date today or later.' };

  const bookings = readBookings();
  if (bookings.some((booking) => booking.date === body.date && booking.status !== 'cancelled')) {
    return { conflict: true, error: 'That date has already been reserved. Please choose another date.' };
  }
  const booking = {
    id: crypto.randomUUID(),
    date: body.date,
    name,
    phone,
    eventType,
    description,
    status: 'reserved',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  bookings.push(booking);
  writeBookings(bookings);
  return { booking };
}

async function handleApi(req, res, pathname, url) {
  if (pathname === '/api/gallery' && req.method === 'GET') {
    const photos = fs.readdirSync(galleryDir)
      .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
      .sort()
      .map((name) => `/assets/gallery/${encodeURIComponent(name)}`);
    json(res, 200, photos);
    return true;
  }

  if (pathname === '/api/availability' && req.method === 'GET') {
    const month = url.searchParams.get('month') || '';
    if (!/^\d{4}-\d{2}$/.test(month)) {
      json(res, 400, { error: 'Choose a valid month.' });
      return true;
    }
    const reservedDates = readBookings()
      .filter((booking) => booking.status !== 'cancelled' && booking.date.startsWith(`${month}-`))
      .map((booking) => booking.date);
    json(res, 200, { month, reservedDates, today: todayInKolkata() });
    return true;
  }

  if (pathname === '/api/bookings' && req.method === 'POST') {
    let body;
    try { body = await readJson(req); }
    catch (error) { json(res, error.status || 400, { error: error.message }); return true; }
    const result = makeBooking(body);
    if (result.error) {
      json(res, result.conflict ? 409 : 400, { error: result.error });
      return true;
    }
    json(res, 201, { booking: result.booking, message: 'Your date is reserved while the admin reviews your request.' });
    return true;
  }

  if (pathname === '/api/admin/status' && req.method === 'GET') {
    json(res, 200, { configured: Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) });
    return true;
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
      json(res, 503, { error: 'Admin login is not configured. Add ADMIN_USERNAME and ADMIN_PASSWORD to .env, then restart the app.' });
      return true;
    }
    const ip = req.socket.remoteAddress || 'local';
    const attempt = loginAttempts.get(ip) || { count: 0, lockedUntil: 0 };
    if (attempt.lockedUntil > Date.now()) {
      json(res, 429, { error: 'Too many attempts. Wait a minute and try again.' });
      return true;
    }
    let body;
    try { body = await readJson(req); }
    catch (error) { json(res, error.status || 400, { error: error.message }); return true; }
    const username = cleanText(body.username, 120);
    const password = typeof body.password === 'string' ? body.password : '';
    const userOk = timingSafeTextEqual(username, process.env.ADMIN_USERNAME);
    const passwordOk = timingSafeTextEqual(password, process.env.ADMIN_PASSWORD);
    if (!userOk || !passwordOk) {
      attempt.count += 1;
      if (attempt.count >= 5) { attempt.count = 0; attempt.lockedUntil = Date.now() + 60_000; }
      loginAttempts.set(ip, attempt);
      json(res, 401, { error: 'Username or password is incorrect.' });
      return true;
    }
    loginAttempts.delete(ip);
    json(res, 200, { ok: true }, { 'Set-Cookie': newSessionCookie() });
    return true;
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    const id = getAdminSession(req);
    if (id) sessions.delete(id);
    json(res, 200, { ok: true }, { 'Set-Cookie': 'sk_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    return true;
  }

  if (pathname.startsWith('/api/admin/')) {
    if (!getAdminSession(req)) {
      json(res, 401, { error: 'Please sign in as an admin.' });
      return true;
    }
    if (pathname === '/api/admin/bookings' && req.method === 'GET') {
      const bookings = readBookings().sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.date.localeCompare(a.date));
      json(res, 200, { bookings });
      return true;
    }
    const match = pathname.match(/^\/api\/admin\/bookings\/([0-9a-f-]+)$/i);
    if ((match || pathname === '/api/admin/bookings') && req.method === 'PATCH') {
      let body;
      try { body = await readJson(req); }
      catch (error) { json(res, error.status || 400, { error: error.message }); return true; }
      if (!['confirmed', 'cancelled'].includes(body.status)) {
        json(res, 400, { error: 'Choose Confirm or Cancel.' });
        return true;
      }
      const bookings = readBookings();
      const bookingId = match?.[1] || body.id;
      const booking = bookings.find((item) => item.id === bookingId);
      if (!booking) { json(res, 404, { error: 'Booking not found.' }); return true; }
      if (booking.status === 'cancelled') { json(res, 409, { error: 'This booking has already been cancelled.' }); return true; }
      if (body.status === 'confirmed' && activeBookingFor(booking.date, booking.id)) {
        json(res, 409, { error: 'Another booking already holds this date.' });
        return true;
      }
      booking.status = body.status;
      booking.updatedAt = new Date().toISOString();
      writeBookings(bookings);
      json(res, 200, { booking });
      return true;
    }
  }

  if (pathname.startsWith('/api/')) {
    json(res, 404, { error: 'API endpoint not found.' });
    return true;
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); }
  catch { res.writeHead(400).end('Bad request'); return; }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400).end('Bad path'); return; }

  try {
    if (await handleApi(req, res, pathname, url)) return;
  } catch (error) {
    console.error('Request failed:', error);
    if (!res.headersSent) json(res, 500, { error: 'Something went wrong. Please try again.' });
    else res.end();
    return;
  }

  const aliases = { '/': '/index.html', '/admin': '/admin.html' };
  const requested = aliases[pathname] || pathname;
  const filePath = path.resolve(root, `.${requested}`);
  const publicFiles = new Set(['index.html', 'admin.html', 'app.js', 'admin.js']);
  const isPublicFile = publicFiles.has(path.relative(root, filePath))
    || filePath.startsWith(`${path.join(root, 'assets')}${path.sep}`);
  if (!isPublicFile) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  });
});

const port = Number(process.env.PORT || 3000);
server.listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`Samuthaya Koodam is running at http://localhost:${port}`);
  if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
    console.warn('Admin access is disabled until ADMIN_USERNAME and ADMIN_PASSWORD are set in .env.');
  }
});
