'use strict';

require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cookieParser = require('cookie-parser');
const { ensureDb, run, all, get, getDbMode } = require('./db');
const {
  hashPasswordSHA1,
  safeEqualHex,
  signToken,
  verifyToken,
  sanitizeText,
  isValidEmail,
  escapeXml,
  csvCell
} = require('./security');

const app = express();
const SITE_URL = (process.env.SITE_URL || 'https://pk-attendance.vercel.app').replace(/\/+$/, '');

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());

// Security & SEO-friendly headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Powered-By', 'PK Attendance');
  next();
});

// Ensure SQLite database is ready for API/dynamic requests
async function requireDb(req, res, next) {
  try {
    await ensureDb();
    next();
  } catch (err) {
    console.error('[DB INIT ERROR]', err);
    res.status(500).json({ error: 'Database initialization failed', detail: err.message });
  }
}

function getTokenFromReq(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.pk_session) {
    return req.cookies.pk_session;
  }
  return null;
}

function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.cookie('pk_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd && Boolean(process.env.VERCEL),
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/'
  });
}

function clearSessionCookie(res) {
  res.clearCookie('pk_session', { path: '/' });
}

function optionalAuth(req, res, next) {
  const token = getTokenFromReq(req);
  const payload = verifyToken(token);
  req.auth = payload || null;
  next();
}

async function requireAuth(req, res, next) {
  const token = getTokenFromReq(req);
  const payload = verifyToken(token);
  if (!payload || !payload.id) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const user = await get(
    'SELECT id, name, email, contact, address, role, department, status, created_at FROM users WHERE id = ?',
    [payload.id]
  );
  if (!user || user.status !== 'active') {
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Session expired or account disabled.' });
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required.' });
  }
  next();
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function nowTimeHM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function computeHours(clockIn, clockOut) {
  if (!clockIn || !clockOut) return 0;
  const [ih, im] = String(clockIn).split(':').map(Number);
  const [oh, om] = String(clockOut).split(':').map(Number);
  if ([ih, im, oh, om].some((n) => Number.isNaN(n))) return 0;
  const diffMin = Math.max(0, (oh * 60 + om) - (ih * 60 + im));
  return Number((diffMin / 60).toFixed(2));
}

function baseUrlFromReq(req) {
  if (process.env.SITE_URL) return SITE_URL;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return host ? `${proto}://${host}` : SITE_URL;
}

// =========================================================================
// HEALTH & META
// =========================================================================
app.get('/api/health', requireDb, async (req, res) => {
  res.json({
    ok: true,
    brand: 'PK Attendance',
    dbMode: getDbMode(),
    timestamp: new Date().toISOString()
  });
});

// =========================================================================
// SEO: DYNAMIC ROBOTS.TXT & SITEMAP.XML
// =========================================================================
app.get('/robots.txt', (req, res) => {
  const base = baseUrlFromReq(req);
  res.type('text/plain').send(
`# robots.txt for PK Attendance — Allow All Bots
User-agent: *
Allow: /

# Search engine crawlers explicitly welcomed
User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: Slurp
Allow: /

User-agent: DuckDuckBot
Allow: /

User-agent: Applebot
Allow: /

Sitemap: ${base}/sitemap.xml
`
  );
});

app.get('/sitemap.xml', requireDb, async (req, res) => {
  const base = baseUrlFromReq(req);
  const today = todayISO();
  const staticPages = [
    { path: '/', priority: '1.0', changefreq: 'daily' },
    { path: '/blog/', priority: '0.9', changefreq: 'weekly' },
    { path: '/register.html', priority: '0.8', changefreq: 'monthly' },
    { path: '/login.html', priority: '0.7', changefreq: 'monthly' },
    { path: '/gdpr.html', priority: '0.6', changefreq: 'monthly' },
    { path: '/privacy.html', priority: '0.5', changefreq: 'monthly' },
    { path: '/terms.html', priority: '0.5', changefreq: 'monthly' },
    { path: '/cookies.html', priority: '0.5', changefreq: 'monthly' }
  ];

  const blogs = await all("SELECT url_path, published_at, slug FROM blogs WHERE status = 'published' ORDER BY published_at DESC");

  const urls = [];
  for (const p of staticPages) {
    urls.push(
`  <url>
    <loc>${escapeXml(base + p.path)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
    );
  }
  for (const b of blogs) {
    const locPath = b.url_path || `/blog/post.html?slug=${encodeURIComponent(b.slug)}`;
    urls.push(
`  <url>
    <loc>${escapeXml(base + locPath)}</loc>
    <lastmod>${escapeXml(b.published_at || today)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.85</priority>
  </url>`
    );
  }

  res.type('application/xml').send(
`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`
  );
});

// =========================================================================
// AUTH ROUTES (SHA1 password hashing as requested)
// =========================================================================
app.post('/api/auth/register', requireDb, async (req, res) => {
  try {
    const name = sanitizeText(req.body.name, 120);
    const email = sanitizeText(req.body.email, 160).toLowerCase();
    const contact = sanitizeText(req.body.contact, 40);
    const address = sanitizeText(req.body.address, 400);
    const department = sanitizeText(req.body.department, 80) || 'General';
    const password = String(req.body.password || '');

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!contact || contact.length < 7) {
      return res.status(400).json({ error: 'Please enter a valid contact number.' });
    }
    if (!address || address.length < 5) {
      return res.status(400).json({ error: 'Please enter your address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const existing = await get('SELECT id FROM users WHERE lower(email) = lower(?)', [email]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = hashPasswordSHA1(password);
    const inserted = await run(
      `INSERT INTO users (name, email, contact, address, password_hash, role, department, status)
       VALUES (?, ?, ?, ?, ?, 'user', ?, 'active')`,
      [name, email, contact, address, passwordHash, department]
    );

    const user = await get(
      'SELECT id, name, email, contact, address, role, department, status, created_at FROM users WHERE id = ?',
      [inserted.lastInsertRowid]
    );
    const token = signToken({ id: user.id, email: user.email, role: user.role });
    setSessionCookie(res, token);

    res.status(201).json({ message: 'Account created successfully!', user, token });
  } catch (err) {
    console.error('[REGISTER ERROR]', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', requireDb, async (req, res) => {
  try {
    const email = sanitizeText(req.body.email, 160).toLowerCase();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Please enter both email and password.' });
    }

    const user = await get(
      'SELECT id, name, email, contact, address, password_hash, role, department, status, created_at FROM users WHERE lower(email) = lower(?)',
      [email]
    );
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ error: 'Your account is currently disabled. Contact admin.' });
    }

    const candidateHash = hashPasswordSHA1(password);
    if (!safeEqualHex(candidateHash, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      contact: user.contact,
      address: user.address,
      role: user.role,
      department: user.department,
      status: user.status,
      created_at: user.created_at
    };
    const token = signToken({ id: safeUser.id, email: safeUser.email, role: safeUser.role });
    setSessionCookie(res, token);

    res.json({
      message: 'Signed in successfully.',
      user: safeUser,
      token,
      redirectTo: safeUser.role === 'admin' ? '/admin.html' : '/dashboard.html'
    });
  } catch (err) {
    console.error('[LOGIN ERROR]', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ message: 'Signed out successfully.' });
});

app.get('/api/auth/me', requireDb, requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.put('/api/auth/profile', requireDb, requireAuth, async (req, res) => {
  const name = sanitizeText(req.body.name, 120);
  const contact = sanitizeText(req.body.contact, 40);
  const address = sanitizeText(req.body.address, 400);
  const department = sanitizeText(req.body.department, 80) || req.user.department;
  if (!name || name.length < 2) {
    return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  }
  await run(
    'UPDATE users SET name = ?, contact = ?, address = ?, department = ? WHERE id = ?',
    [name, contact, address, department, req.user.id]
  );
  const updated = await get(
    'SELECT id, name, email, contact, address, role, department, status, created_at FROM users WHERE id = ?',
    [req.user.id]
  );
  res.json({ message: 'Profile updated.', user: updated });
});

// GDPR Art. 20 — Download Personal Data (JSON)
app.get('/api/auth/export-data', requireDb, requireAuth, async (req, res) => {
  const attendance = await all('SELECT date, clock_in, clock_out, status, work_hours, location, note FROM attendance WHERE user_id = ? ORDER BY date DESC', [req.user.id]);
  const leaves = await all('SELECT start_date, end_date, leave_type, reason, status, created_at FROM leave_requests WHERE user_id = ? ORDER BY created_at DESC', [req.user.id]);

  const payload = {
    exported_at: new Date().toISOString(),
    controller: 'PK Attendance',
    gdpr_reference: 'Article 20 — Right to Data Portability',
    profile: req.user,
    attendance_records: attendance,
    leave_requests: leaves
  };
  res.setHeader('Content-Disposition', `attachment; filename="pk-attendance-data-${req.user.id}.json"`);
  res.json(payload);
});

// GDPR Art. 17 — Self Delete Account
app.delete('/api/auth/account', requireDb, requireAuth, async (req, res) => {
  if (req.user.role === 'admin') {
    return res.status(400).json({ error: 'Primary admin account cannot be self-deleted.' });
  }
  await run('DELETE FROM attendance WHERE user_id = ?', [req.user.id]);
  await run('DELETE FROM leave_requests WHERE user_id = ?', [req.user.id]);
  await run('DELETE FROM users WHERE id = ?', [req.user.id]);
  clearSessionCookie(res);
  res.json({ message: 'Your account and attendance records have been permanently deleted.' });
});

// =========================================================================
// USER ATTENDANCE ROUTES
// =========================================================================
app.post('/api/attendance/clock-in', requireDb, requireAuth, async (req, res) => {
  const date = sanitizeText(req.body.date, 10) || todayISO();
  const time = sanitizeText(req.body.time, 5) || nowTimeHM();
  const location = sanitizeText(req.body.location, 80) || 'Web Portal';
  const note = sanitizeText(req.body.note, 200);

  const existing = await get('SELECT * FROM attendance WHERE user_id = ? AND date = ?', [req.user.id, date]);
  if (existing && existing.clock_in) {
    return res.status(409).json({ error: `Already clocked in today at ${existing.clock_in}.`, record: existing });
  }

  const [hh, mm] = time.split(':').map(Number);
  const status = (hh > 9 || (hh === 9 && mm > 15)) ? 'Late' : 'Present';

  if (existing) {
    await run(
      'UPDATE attendance SET clock_in = ?, status = ?, location = ?, note = ? WHERE id = ?',
      [time, status, location, note, existing.id]
    );
  } else {
    await run(
      'INSERT INTO attendance (user_id, date, clock_in, status, work_hours, location, note) VALUES (?, ?, ?, ?, 0, ?, ?)',
      [req.user.id, date, time, status, location, note]
    );
  }
  const record = await get('SELECT * FROM attendance WHERE user_id = ? AND date = ?', [req.user.id, date]);
  res.json({ message: `Clocked in at ${time} (${status}).`, record });
});

app.post('/api/attendance/clock-out', requireDb, requireAuth, async (req, res) => {
  const date = sanitizeText(req.body.date, 10) || todayISO();
  const time = sanitizeText(req.body.time, 5) || nowTimeHM();

  const existing = await get('SELECT * FROM attendance WHERE user_id = ? AND date = ?', [req.user.id, date]);
  if (!existing || !existing.clock_in) {
    return res.status(400).json({ error: 'You must clock in before clocking out.' });
  }
  if (existing.clock_out) {
    return res.status(409).json({ error: `Already clocked out today at ${existing.clock_out}.`, record: existing });
  }

  let hours = computeHours(existing.clock_in, time);
  // If user tests clock-in and clock-out within the same minute, store a minimal measurable value
  if (hours === 0) hours = 0.02;

  await run(
    'UPDATE attendance SET clock_out = ?, work_hours = ? WHERE id = ?',
    [time, hours, existing.id]
  );
  const record = await get('SELECT * FROM attendance WHERE user_id = ? AND date = ?', [req.user.id, date]);
  res.json({ message: `Clocked out at ${time}. Total hours: ${hours.toFixed(2)}h.`, record });
});

app.get('/api/attendance/me', requireDb, requireAuth, async (req, res) => {
  const month = sanitizeText(req.query.month, 7);
  let records;
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    records = await all(
      'SELECT * FROM attendance WHERE user_id = ? AND substr(date, 1, 7) = ? ORDER BY date DESC',
      [req.user.id, month]
    );
  } else {
    records = await all(
      'SELECT * FROM attendance WHERE user_id = ? ORDER BY date DESC LIMIT 60',
      [req.user.id]
    );
  }

  const today = todayISO();
  const todayRecord = await get('SELECT * FROM attendance WHERE user_id = ? AND date = ?', [req.user.id, today]);
  const leaves = await all('SELECT * FROM leave_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 20', [req.user.id]);

  const presentDays = records.filter((r) => r.status === 'Present' || r.status === 'Late').length;
  const lateDays = records.filter((r) => r.status === 'Late').length;
  const totalHours = Number(records.reduce((acc, r) => acc + Number(r.work_hours || 0), 0).toFixed(2));
  const attendanceRate = records.length ? Math.round((presentDays / records.length) * 100) : 100;

  res.json({
    today,
    todayRecord,
    records,
    leaves,
    summary: {
      presentDays,
      lateDays,
      totalDays: records.length,
      totalHours,
      attendanceRate
    }
  });
});

app.get('/api/attendance/export-csv', requireDb, requireAuth, async (req, res) => {
  const records = await all('SELECT date, clock_in, clock_out, status, work_hours, location, note FROM attendance WHERE user_id = ? ORDER BY date DESC', [req.user.id]);
  const header = ['Date', 'Clock In', 'Clock Out', 'Status', 'Work Hours', 'Location', 'Note'];
  const lines = [header.join(',')];
  for (const r of records) {
    lines.push([r.date, r.clock_in || '', r.clock_out || '', r.status, r.work_hours, r.location, r.note].map(csvCell).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="pk-attendance-log-${todayISO()}.csv"`);
  res.send(lines.join('\n'));
});

app.post('/api/leaves', requireDb, requireAuth, async (req, res) => {
  const startDate = sanitizeText(req.body.start_date, 10);
  const endDate = sanitizeText(req.body.end_date, 10) || startDate;
  const leaveType = sanitizeText(req.body.leave_type, 40) || 'Casual';
  const reason = sanitizeText(req.body.reason, 400);

  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return res.status(400).json({ error: 'Please pick a valid start date.' });
  }
  if (!reason) {
    return res.status(400).json({ error: 'Please enter a brief reason for leave.' });
  }
  await run(
    'INSERT INTO leave_requests (user_id, start_date, end_date, leave_type, reason, status) VALUES (?, ?, ?, ?, ?, ?)',
    [req.user.id, startDate, endDate, leaveType, reason, 'Pending']
  );
  res.status(201).json({ message: 'Leave request submitted for admin approval.' });
});

// =========================================================================
// PUBLIC BLOGS API
// =========================================================================
app.get('/api/blogs', requireDb, async (req, res) => {
  const category = sanitizeText(req.query.category, 60);
  let sql = "SELECT id, slug, title, meta_title, meta_description, meta_keywords, excerpt, category, author, reading_time, published_at, url_path, image, featured FROM blogs WHERE status = 'published'";
  const params = [];
  if (category && category.toLowerCase() !== 'all') {
    sql += ' AND lower(category) = lower(?)';
    params.push(category);
  }
  sql += ' ORDER BY published_at DESC, id DESC';
  const blogs = await all(sql, params);
  res.json({ blogs });
});

app.get('/api/blogs/:slug', requireDb, async (req, res) => {
  const blog = await get("SELECT * FROM blogs WHERE slug = ? AND status = 'published'", [req.params.slug]);
  if (!blog) return res.status(404).json({ error: 'Blog post not found.' });
  res.json({ blog });
});

// =========================================================================
// COOKIE CONSENT & GDPR PUBLIC ROUTES
// =========================================================================
app.post('/api/consent', requireDb, async (req, res) => {
  const visitorId = sanitizeText(req.body.visitor_id, 80) || 'anon';
  const analytics = req.body.analytics ? 1 : 0;
  const preferences = req.body.preferences ? 1 : 0;
  const marketing = req.body.marketing ? 1 : 0;
  const action = sanitizeText(req.body.action, 40) || 'custom';
  const ua = sanitizeText(req.headers['user-agent'] || '', 220);

  await run(
    'INSERT INTO consent_logs (visitor_id, necessary, analytics, preferences, marketing, action, user_agent) VALUES (?, 1, ?, ?, ?, ?, ?)',
    [visitorId, analytics, preferences, marketing, action, ua]
  );
  res.status(201).json({ ok: true, saved: { necessary: true, analytics: Boolean(analytics), preferences: Boolean(preferences), marketing: Boolean(marketing) } });
});

app.post('/api/gdpr/request', requireDb, async (req, res) => {
  const name = sanitizeText(req.body.name, 120);
  const email = sanitizeText(req.body.email, 160).toLowerCase();
  const requestType = sanitizeText(req.body.request_type, 80) || 'Access My Data (Art. 15)';
  const details = sanitizeText(req.body.details, 1000);

  if (!name || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Please provide your name and a valid email address.' });
  }
  await run(
    'INSERT INTO gdpr_requests (name, email, request_type, details, status) VALUES (?, ?, ?, ?, ?)',
    [name, email, requestType, details, 'Received']
  );
  res.status(201).json({ message: 'Your GDPR Data Subject Request has been logged. Our DPO responds within 30 days.' });
});

// =========================================================================
// ADMIN ROUTES
// =========================================================================
app.get('/api/admin/overview', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const today = todayISO();
  const totalUsersRow = await get("SELECT COUNT(*) AS c FROM users WHERE role = 'user'", []);
  const presentTodayRow = await get("SELECT COUNT(*) AS c FROM attendance WHERE date = ? AND status IN ('Present','Late')", [today]);
  const lateTodayRow = await get("SELECT COUNT(*) AS c FROM attendance WHERE date = ? AND status = 'Late'", [today]);
  const totalLogsRow = await get('SELECT COUNT(*) AS c FROM attendance', []);
  const blogsRow = await get("SELECT COUNT(*) AS c FROM blogs WHERE status = 'published'", []);
  const pendingLeavesRow = await get("SELECT COUNT(*) AS c FROM leave_requests WHERE status = 'Pending'", []);
  const consentsRow = await get('SELECT COUNT(*) AS c FROM consent_logs', []);

  // 7-day trend
  const trend = [];
  const now = new Date();
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - d);
    const iso = dt.toISOString().slice(0, 10);
    const p = await get("SELECT COUNT(*) AS c FROM attendance WHERE date = ? AND status = 'Present'", [iso]);
    const l = await get("SELECT COUNT(*) AS c FROM attendance WHERE date = ? AND status = 'Late'", [iso]);
    const o = await get("SELECT COUNT(*) AS c FROM attendance WHERE date = ? AND status IN ('Absent','On Leave')", [iso]);
    trend.push({ date: iso, label: iso.slice(5), present: Number(p?.c || 0), late: Number(l?.c || 0), other: Number(o?.c || 0) });
  }

  const totalUsers = Number(totalUsersRow?.c || 0);
  const presentToday = Number(presentTodayRow?.c || 0);
  res.json({
    kpis: {
      totalUsers,
      presentToday,
      lateToday: Number(lateTodayRow?.c || 0),
      attendanceRate: totalUsers ? Math.round((presentToday / totalUsers) * 100) : 0,
      totalLogs: Number(totalLogsRow?.c || 0),
      blogsCount: Number(blogsRow?.c || 0),
      pendingLeaves: Number(pendingLeavesRow?.c || 0),
      consentLogsCount: Number(consentsRow?.c || 0)
    },
    trend,
    dbMode: getDbMode()
  });
});

// Admin Users
app.get('/api/admin/users', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const users = await all(
    'SELECT id, name, email, contact, address, role, department, status, created_at FROM users ORDER BY role ASC, created_at DESC'
  );
  res.json({ users });
});

app.patch('/api/admin/users/:id', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const status = sanitizeText(req.body.status, 20);
  const department = sanitizeText(req.body.department, 80);
  const existing = await get('SELECT id, role FROM users WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'User not found.' });
  if (existing.role === 'admin' && status === 'disabled') {
    return res.status(400).json({ error: 'Cannot disable admin account.' });
  }
  await run(
    'UPDATE users SET status = COALESCE(NULLIF(?, ""), status), department = COALESCE(NULLIF(?, ""), department) WHERE id = ?',
    [status, department, id]
  );
  res.json({ message: 'User updated.' });
});

app.delete('/api/admin/users/:id', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await get('SELECT id, role FROM users WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'User not found.' });
  if (existing.role === 'admin') return res.status(400).json({ error: 'Cannot delete admin account.' });
  await run('DELETE FROM attendance WHERE user_id = ?', [id]);
  await run('DELETE FROM leave_requests WHERE user_id = ?', [id]);
  await run('DELETE FROM users WHERE id = ?', [id]);
  res.json({ message: 'User deleted.' });
});

// Admin Attendance
app.get('/api/admin/attendance', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const date = sanitizeText(req.query.date, 10);
  let sql = `SELECT a.*, u.name AS user_name, u.email AS user_email, u.department
             FROM attendance a JOIN users u ON a.user_id = u.id`;
  const params = [];
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    sql += ' WHERE a.date = ?';
    params.push(date);
  }
  sql += ' ORDER BY a.date DESC, a.id DESC LIMIT 120';
  const records = await all(sql, params);
  res.json({ records });
});

app.post('/api/admin/attendance', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const userId = Number(req.body.user_id);
  const date = sanitizeText(req.body.date, 10) || todayISO();
  const status = sanitizeText(req.body.status, 30) || 'Present';
  const clockIn = sanitizeText(req.body.clock_in, 5) || (status === 'Absent' || status === 'On Leave' ? null : '09:00');
  const clockOut = sanitizeText(req.body.clock_out, 5) || (status === 'Absent' || status === 'On Leave' ? null : '18:00');
  const note = sanitizeText(req.body.note, 200);
  const workHours = computeHours(clockIn, clockOut);

  const existing = await get('SELECT id FROM attendance WHERE user_id = ? AND date = ?', [userId, date]);
  if (existing) {
    await run(
      'UPDATE attendance SET clock_in = ?, clock_out = ?, status = ?, work_hours = ?, note = ? WHERE id = ?',
      [clockIn, clockOut, status, workHours, note, existing.id]
    );
  } else {
    await run(
      'INSERT INTO attendance (user_id, date, clock_in, clock_out, status, work_hours, location, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [userId, date, clockIn, clockOut, status, workHours, 'Admin Entry', note]
    );
  }
  res.json({ message: 'Attendance record saved.' });
});

// Admin Leaves
app.get('/api/admin/leaves', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const leaves = await all(
    `SELECT l.*, u.name AS user_name, u.email AS user_email
     FROM leave_requests l JOIN users u ON l.user_id = u.id
     ORDER BY l.created_at DESC LIMIT 80`
  );
  res.json({ leaves });
});

app.patch('/api/admin/leaves/:id', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const status = sanitizeText(req.body.status, 20);
  if (!['Approved', 'Rejected', 'Pending'].includes(status)) {
    return res.status(400).json({ error: 'Invalid leave status.' });
  }
  await run('UPDATE leave_requests SET status = ? WHERE id = ?', [status, id]);
  res.json({ message: `Leave marked ${status}.` });
});

// Admin Blogs
app.get('/api/admin/blogs', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const blogs = await all('SELECT * FROM blogs ORDER BY published_at DESC, id DESC');
  res.json({ blogs });
});

app.post('/api/admin/blogs', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const title = sanitizeText(req.body.title, 180);
  const slug = (sanitizeText(req.body.slug, 140) || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const metaTitle = sanitizeText(req.body.meta_title, 160) || `${title} | PK Attendance`;
  const metaDescription = sanitizeText(req.body.meta_description, 320);
  const metaKeywords = sanitizeText(req.body.meta_keywords, 320);
  const excerpt = sanitizeText(req.body.excerpt, 400) || metaDescription;
  const category = sanitizeText(req.body.category, 60) || 'Guides';
  const author = sanitizeText(req.body.author, 80) || 'Prajwal Kulkarni';
  const readingTime = sanitizeText(req.body.reading_time, 30) || '5 min read';
  const image = sanitizeText(req.body.image, 240) || '/assets/blog-complete-guide.svg';
  const contentHtml = String(req.body.content_html || '').trim();

  if (!title || !metaDescription) {
    return res.status(400).json({ error: 'Title and Meta Description are required.' });
  }
  const urlPath = `/blog/post.html?slug=${encodeURIComponent(slug)}`;
  try {
    await run(
      `INSERT INTO blogs (slug, title, meta_title, meta_description, meta_keywords, excerpt, category, author, reading_time, published_at, url_path, image, content_html, featured, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'published')`,
      [slug, title, metaTitle, metaDescription, metaKeywords, excerpt, category, author, readingTime, todayISO(), urlPath, image, contentHtml]
    );
    res.status(201).json({ message: 'Blog published and added to sitemap.xml!' });
  } catch {
    res.status(409).json({ error: 'A blog with that slug already exists.' });
  }
});

// Admin Consent & GDPR audit logs
app.get('/api/admin/compliance', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const consents = await all('SELECT * FROM consent_logs ORDER BY created_at DESC LIMIT 100');
  const requests = await all('SELECT * FROM gdpr_requests ORDER BY created_at DESC LIMIT 100');
  res.json({ consents, requests });
});

app.patch('/api/admin/gdpr/:id', requireDb, requireAuth, requireAdmin, async (req, res) => {
  const status = sanitizeText(req.body.status, 30) || 'Completed';
  await run('UPDATE gdpr_requests SET status = ? WHERE id = ?', [status, Number(req.params.id)]);
  res.json({ message: `GDPR request marked ${status}.` });
});

// =========================================================================
// STATIC FILES & 404 FALLBACK
// =========================================================================
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir, { extensions: ['html'] }));

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  const notFound = path.join(publicDir, '404.html');
  if (fs.existsSync(notFound)) {
    return res.status(404).sendFile(notFound);
  }
  res.status(404).send('404 Not Found — PK Attendance');
});

module.exports = app;
