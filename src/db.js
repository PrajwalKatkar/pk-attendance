'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const initSqlJs = require('sql.js');
const { hashPasswordSHA1 } = require('./security');
const { SEED_BLOGS } = require('./seed-data');

/**
 * Dual-mode SQLite database adapter:
 * - Production cloud persistence when TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN) is configured (via @libsql/client).
 * - Embedded SQLite (sql.js WebAssembly) everywhere else:
 *   - Local: ./data/pk-attendance.sqlite
 *   - Vercel Serverless (read-only fs): /tmp/pk-attendance.sqlite
 */

const isVercel = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const LOCAL_DB_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = isVercel
  ? path.join(os.tmpdir(), 'pk-attendance.sqlite')
  : path.join(LOCAL_DB_DIR, 'pk-attendance.sqlite');

const USE_TURSO = Boolean(process.env.TURSO_DATABASE_URL);

let tursoClient = null;
let sqlJsDb = null;
let initPromise = null;

function persistSqlJs() {
  if (!sqlJsDb) return;
  try {
    if (!isVercel && !fs.existsSync(LOCAL_DB_DIR)) {
      fs.mkdirSync(LOCAL_DB_DIR, { recursive: true });
    }
    const data = sqlJsDb.export();
    fs.writeFileSync(DB_FILE, Buffer.from(data));
  } catch (err) {
    console.warn('[DB] Persist warning:', err.message);
  }
}

async function execRaw(sql, params = []) {
  if (USE_TURSO) {
    return tursoClient.execute({ sql, args: params });
  }
  sqlJsDb.run(sql, params);
}

async function run(sql, params = []) {
  await ensureDb();
  if (USE_TURSO) {
    const res = await tursoClient.execute({ sql, args: params });
    return {
      changes: Number(res.rowsAffected || 0),
      lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null
    };
  }
  sqlJsDb.run(sql, params);
  const changesRes = sqlJsDb.exec('SELECT changes() AS c, last_insert_rowid() AS id');
  const row = changesRes[0]?.values?.[0] || [0, null];
  persistSqlJs();
  return { changes: Number(row[0] || 0), lastInsertRowid: Number(row[1] || 0) };
}

async function all(sql, params = []) {
  await ensureDb();
  if (USE_TURSO) {
    const res = await tursoClient.execute({ sql, args: params });
    return res.rows.map((r) => ({ ...r }));
  }
  const stmt = sqlJsDb.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

async function get(sql, params = []) {
  const rows = await all(sql, params);
  return rows[0] || null;
}

async function createSchema() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      contact TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      department TEXT NOT NULL DEFAULT 'General',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      clock_in TEXT,
      clock_out TEXT,
      status TEXT NOT NULL DEFAULT 'Present',
      work_hours REAL NOT NULL DEFAULT 0,
      location TEXT NOT NULL DEFAULT 'Web Portal',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      leave_type TEXT NOT NULL DEFAULT 'Casual',
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS blogs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      meta_title TEXT NOT NULL,
      meta_description TEXT NOT NULL,
      meta_keywords TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      category TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT 'Prajwal Kulkarni',
      reading_time TEXT NOT NULL DEFAULT '6 min read',
      published_at TEXT NOT NULL,
      url_path TEXT NOT NULL,
      image TEXT NOT NULL DEFAULT '/assets/blog-complete-guide.svg',
      content_html TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS consent_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      necessary INTEGER NOT NULL DEFAULT 1,
      analytics INTEGER NOT NULL DEFAULT 0,
      preferences INTEGER NOT NULL DEFAULT 0,
      marketing INTEGER NOT NULL DEFAULT 0,
      action TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS gdpr_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      request_type TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Received',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  ];

  for (const sql of statements) {
    await execRaw(sql);
  }
}

async function seedDatabase() {
  // 1. Seed default Admin account: marioescape9@gmail.com / prajwal@123 (SHA1)
  const adminEmail = 'marioescape9@gmail.com';
  const adminHash = hashPasswordSHA1('prajwal@123');
  const existingAdmin = await queryOneRaw('SELECT id FROM users WHERE lower(email) = lower(?)', [adminEmail]);
  if (!existingAdmin) {
    await execRaw(
      `INSERT INTO users (name, email, contact, address, password_hash, role, department, status)
       VALUES (?, ?, ?, ?, ?, 'admin', 'Executive', 'active')`,
      ['Prajwal (Admin)', adminEmail, '+91 98765 43210', 'PK Attendance HQ, Pune, India', adminHash]
    );
  }

  // 2. Seed demo team members so Admin dashboard & attendance analytics look alive immediately
  const demoUsers = [
    ['Aarav Sharma', 'aarav@pkattendance.com', '+91 98111 22334', 'Baner, Pune, MH', 'Engineering'],
    ['Priya Nair', 'priya@pkattendance.com', '+91 98222 33445', 'Indiranagar, Bengaluru, KA', 'Design'],
    ['Rohan Deshmukh', 'rohan@pkattendance.com', '+91 98333 44556', 'Andheri West, Mumbai, MH', 'Operations'],
    ['Ananya Verma', 'ananya@pkattendance.com', '+91 98444 55667', 'Cyber City, Gurugram, HR', 'HR & People'],
    ['Vikram Patel', 'vikram@pkattendance.com', '+91 98555 66778', 'SG Highway, Ahmedabad, GJ', 'Sales']
  ];
  const demoHash = hashPasswordSHA1('demo@123');
  for (const [name, email, contact, address, dept] of demoUsers) {
    const exists = await queryOneRaw('SELECT id FROM users WHERE lower(email) = lower(?)', [email]);
    if (!exists) {
      await execRaw(
        `INSERT INTO users (name, email, contact, address, password_hash, role, department, status)
         VALUES (?, ?, ?, ?, ?, 'user', ?, 'active')`,
        [name, email, contact, address, demoHash, dept]
      );
    }
  }

  // 3. Seed 7 days of attendance records if table is empty
  const attCount = await queryOneRaw('SELECT COUNT(*) AS c FROM attendance', []);
  if (!attCount || Number(attCount.c) === 0) {
    const users = await queryAllRaw("SELECT id, email FROM users WHERE role = 'user'", []);
    const now = new Date();
    const patterns = [
      { inH: 9, inM: 2, outH: 18, outM: 8, status: 'Present', loc: 'Office BioScan' },
      { inH: 9, inM: 24, outH: 18, outM: 15, status: 'Late', loc: 'Web Portal' },
      { inH: 8, inM: 56, outH: 17, outM: 58, status: 'Present', loc: 'NFC Badge' },
      { inH: 9, inM: 5, outH: 18, outM: 20, status: 'Present', loc: 'Remote Web' },
      { inH: 9, inM: 12, outH: 18, outM: 4, status: 'Present', loc: 'Office BioScan' }
    ];
    for (let d = 6; d >= 0; d--) {
      const dt = new Date(now);
      dt.setDate(now.getDate() - d);
      const isoDate = dt.toISOString().slice(0, 10);
      for (let i = 0; i < users.length; i++) {
        const u = users[i];
        // Make one user absent on a past day for realistic metrics
        if (d === 2 && i === 3) {
          await execRaw(
            `INSERT OR IGNORE INTO attendance (user_id, date, clock_in, clock_out, status, work_hours, location, note)
             VALUES (?, ?, NULL, NULL, 'On Leave', 0, 'System', 'Approved Casual Leave')`,
            [u.id, isoDate]
          );
          continue;
        }
        const p = patterns[(i + d) % patterns.length];
        const cin = `${String(p.inH).padStart(2, '0')}:${String(p.inM).padStart(2, '0')}`;
        const cout = d === 0 && i >= 3 ? null : `${String(p.outH).padStart(2, '0')}:${String(p.outM).padStart(2, '0')}`;
        const hrs = cout ? Number((((p.outH * 60 + p.outM) - (p.inH * 60 + p.inM)) / 60).toFixed(2)) : 0;
        await execRaw(
          `INSERT OR IGNORE INTO attendance (user_id, date, clock_in, clock_out, status, work_hours, location, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, '')`,
          [u.id, isoDate, cin, cout, p.status, hrs, p.loc]
        );
      }
    }
  }

  // Safe migration: add image column to existing blogs tables if missing
  try {
    await execRaw("ALTER TABLE blogs ADD COLUMN image TEXT NOT NULL DEFAULT '/assets/blog-complete-guide.svg'");
  } catch {}

  // 4. Seed 6 SEO Blog entries (and backfill image path on existing rows)
  for (const blog of SEED_BLOGS) {
    const exists = await queryOneRaw('SELECT id, image FROM blogs WHERE slug = ?', [blog.slug]);
    if (!exists) {
      await execRaw(
        `INSERT INTO blogs (slug, title, meta_title, meta_description, meta_keywords, excerpt, category, author, reading_time, published_at, url_path, image, content_html, featured, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')`,
        [
          blog.slug, blog.title, blog.meta_title, blog.meta_description,
          blog.meta_keywords, blog.excerpt, blog.category, blog.author,
          blog.reading_time, blog.published_at, blog.url_path,
          blog.image || '/assets/blog-complete-guide.svg',
          blog.content_html || '', blog.featured ? 1 : 0
        ]
      );
    } else if (blog.image) {
      await execRaw('UPDATE blogs SET image = ?, category = ? WHERE slug = ?', [blog.image, blog.category, blog.slug]);
    }
  }
}

async function queryAllRaw(sql, params = []) {
  if (USE_TURSO) {
    const res = await tursoClient.execute({ sql, args: params });
    return res.rows.map((r) => ({ ...r }));
  }
  const stmt = sqlJsDb.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

async function queryOneRaw(sql, params = []) {
  const rows = await queryAllRaw(sql, params);
  return rows[0] || null;
}

async function ensureDb() {
  if (!initPromise) {
    initPromise = (async () => {
      if (USE_TURSO) {
        const { createClient } = require('@libsql/client');
        tursoClient = createClient({
          url: process.env.TURSO_DATABASE_URL,
          authToken: process.env.TURSO_AUTH_TOKEN
        });
      } else {
        const wasmCandidates = [
          path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
          path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
        ];
        const wasmPath = wasmCandidates.find((p) => fs.existsSync(p));
        const SQL = await initSqlJs(wasmPath ? { locateFile: () => wasmPath } : {});
        if (fs.existsSync(DB_FILE)) {
          const buf = fs.readFileSync(DB_FILE);
          sqlJsDb = new SQL.Database(buf);
        } else {
          sqlJsDb = new SQL.Database();
        }
        sqlJsDb.run('PRAGMA foreign_keys = ON');
      }

      await createSchema();
      await seedDatabase();
      if (!USE_TURSO) persistSqlJs();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

function getDbMode() {
  if (USE_TURSO) return 'turso-libsql';
  if (isVercel) return 'sqlite-wasm-tmp';
  return 'sqlite-wasm-local';
}

module.exports = {
  ensureDb,
  run,
  all,
  get,
  getDbMode,
  DB_FILE
};
