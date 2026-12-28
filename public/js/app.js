/* PK Attendance — Core Shared UI, Auth, Theme, Toast & Animation Helpers */
(function () {
  'use strict';

  const PK = (window.PK = window.PK || {});

  // -------- THEME (Light / Dark) --------
  const THEME_KEY = 'pk_theme';
  function applyTheme(theme) {
    const html = document.documentElement;
    if (theme === 'dark') html.classList.add('dark');
    else html.classList.remove('dark');
    document.querySelectorAll('[data-theme-icon]').forEach((el) => {
      el.innerHTML = theme === 'dark'
        ? '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364-.707-.707M6.343 6.343l-.707-.707m12.728 0-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"/></svg>'
        : '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/></svg>';
    });
  }

  PK.toggleTheme = function () {
    const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  };

  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme === 'dark' || savedTheme === 'light') {
    applyTheme(savedTheme);
  } else {
    applyTheme('light');
  }

  // -------- AUTH TOKEN HELPER --------
  PK.getToken = () => localStorage.getItem('pk_token') || '';
  PK.setToken = (t) => (t ? localStorage.setItem('pk_token', t) : localStorage.removeItem('pk_token'));
  PK.getCachedUser = () => {
    try { return JSON.parse(localStorage.getItem('pk_user') || 'null'); } catch { return null; }
  };
  PK.setCachedUser = (u) => (u ? localStorage.setItem('pk_user', JSON.stringify(u)) : localStorage.removeItem('pk_user'));

  PK.api = async function (url, options = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    const token = PK.getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(url, Object.assign({ credentials: 'same-origin' }, options, { headers }));
    let data = {};
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      data = await res.json();
    } else {
      data = { raw: await res.text() };
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  };

  PK.logout = async function () {
    try { await PK.api('/api/auth/logout', { method: 'POST' }); } catch {}
    PK.setToken('');
    PK.setCachedUser(null);
    PK.toast('Signed out successfully', 'info');
    setTimeout(() => (window.location.href = '/'), 350);
  };

  // -------- TOAST NOTIFICATIONS --------
  PK.toast = function (message, type = 'success') {
    let stack = document.getElementById('pk-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'pk-toast-stack';
      stack.className = 'fixed bottom-5 right-5 z-[90] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none';
      document.body.appendChild(stack);
    }
    const palette = {
      success: 'bg-slate-900 text-white border-emerald-500/60',
      error: 'bg-rose-950 text-rose-50 border-rose-500/60',
      info: 'bg-slate-900 text-white border-brand-500/60'
    };
    const dot = {
      success: 'bg-emerald-400',
      error: 'bg-rose-400',
      info: 'bg-brand-400'
    };
    const el = document.createElement('div');
    el.className = `pk-toast pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border shadow-2xl text-sm font-medium ${palette[type] || palette.info}`;
    el.innerHTML = `<span class="w-2.5 h-2.5 rounded-full shrink-0 ${dot[type] || dot.info}"></span><span class="flex-1">${PK.esc(message)}</span>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(16px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  };

  PK.esc = function (str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  };

  PK.fmtMoney = (n) => '$' + Number(n || 0).toFixed(2);

  // -------- SCROLL REVEAL --------
  function initReveals() {
    const items = document.querySelectorAll('.reveal');
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12 });
    items.forEach((el) => io.observe(el));
  }

  // -------- ANIMATED COUNTERS --------
  function initCounters() {
    const els = document.querySelectorAll('[data-count-to]');
    if (!els.length) return;
    const animate = (el) => {
      const target = Number(el.dataset.countTo || 0);
      const decimals = Number(el.dataset.decimals || 0);
      const suffix = el.dataset.suffix || '';
      const prefix = el.dataset.prefix || '';
      const duration = 1350;
      const start = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const val = target * eased;
        el.textContent = prefix + val.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          animate(e.target);
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.25 });
    els.forEach((el) => io.observe(el));
  }

  // -------- READING PROGRESS BAR (BLOG) --------
  function initReadingProgress() {
    const bar = document.getElementById('reading-progress');
    if (!bar) return;
    window.addEventListener('scroll', () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const pct = h > 0 ? Math.min(100, Math.max(0, (window.scrollY / h) * 100)) : 0;
      bar.style.width = pct + '%';
    }, { passive: true });
  }

  // -------- SHARED NAV AUTH STATE & MOBILE DRAWER --------
  function initNav() {
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', PK.toggleTheme);
    });
    const mobileBtn = document.getElementById('mobile-menu-btn');
    const mobileMenu = document.getElementById('mobile-menu');
    if (mobileBtn && mobileMenu) {
      mobileBtn.addEventListener('click', () => {
        mobileMenu.classList.toggle('hidden');
      });
    }
    const user = PK.getCachedUser();
    const slot = document.getElementById('nav-auth-slot');
    if (slot && user) {
      const dashHref = user.role === 'admin' ? '/admin.html' : '/dashboard.html';
      const label = user.role === 'admin' ? 'Admin Panel' : 'Dashboard';
      slot.innerHTML = `
        <a href="${dashHref}" class="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition btn-shine">${label}</a>
        <button onclick="PK.logout()" class="px-3 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">Logout</button>
      `;
    }
    // Highlight current theme icons after DOM ready
    applyTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  }

  document.addEventListener('DOMContentLoaded', () => {
    initNav();
    initReveals();
    initCounters();
    initReadingProgress();
  });
})();
