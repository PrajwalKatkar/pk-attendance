# PK Attendance

**PK Attendance** is a full-stack, SEO-optimized **Attendance Tracker Web App** built with **HTML5, Tailwind CSS, Vanilla JavaScript, Node.js (Express), and SQLite** — ready for one-click deployment on **Vercel**.

## Features

- **Actors & Auth (SHA-1 passwords in SQLite + HMAC signed HTTP-only sessions)**
  - **User**: Register with Name, Email, Contact, Address, Department, Password (SHA-1) · Login with Email & Password · Live Clock-In / Clock-Out · Attendance Logs · Leave Requests · CSV Export · GDPR Data Export (JSON) & Self-Delete Account.
  - **Admin** *(default seeded credentials: `marioescape9@gmail.com` / `prajwal@123`)*: Overview KPIs · 7-Day Attendance Trend Chart · Approve/Reject Leaves · Manage Users · Publish SEO Blogs (auto-added to `/sitemap.xml`) · Audit Cookie Consent Logs & GDPR Requests.
- **SEO & Compliance**
  - Targeted Meta Title, Meta Description, Meta Keywords, Canonical URLs, Open Graph & Twitter Cards, and JSON-LD Schema (`Organization`, `WebSite`, `SoftwareApplication`, `FAQPage`, `BlogPosting`, `BreadcrumbList`).
  - **6 full static SEO blog articles** under `/blog/` plus `/blog/post.html` for admin-published articles.
  - `robots.txt` allowing all bots (`Googlebot`, `Bingbot`, etc.) and dynamic/static `sitemap.xml`.
  - Legal pages: `terms.html`, `privacy.html`, `cookies.html`, `gdpr.html` (with live GDPR Data Subject Request form).
  - Granular **Cookie Policy Acceptance Banner & Preferences Modal** logged to SQLite.

## Local Development

```bash
npm install
npm run build:css
npm start
```

Open `http://localhost:3000`.

## Deploying to Vercel

1. Push this repository to GitHub (or run `vercel` from the project root).
2. Vercel reads `vercel.json`, builds `public/css/styles.css`, serves static files from `public/`, and routes `/api/*`, `/sitemap.xml`, and `/robots.txt` to `api/index.js`.
3. Recommended environment variables in Vercel Project Settings:
   - `SESSION_SECRET`: strong random string
   - `SITE_URL`: your production domain (e.g. `https://pk-attendance.vercel.app`)
   - *(Optional for permanent serverless persistence)* `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` — without them, PK Attendance runs seamlessly with embedded WebAssembly SQLite (`sql.js`) in `/tmp`.
