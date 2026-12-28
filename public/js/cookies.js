/* PK Attendance — GDPR Cookie Policy Acceptance Banner & Preferences Manager */
(function () {
  'use strict';

  const CONSENT_KEY = 'pk_cookie_consent_v1';
  const VISITOR_KEY = 'pk_visitor_id';

  function getVisitorId() {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = 'v_' + Math.random().toString(36).slice(2, 11) + '_' + Date.now().toString(36);
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  }

  function getConsent() {
    try { return JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null'); } catch { return null; }
  }

  function setCookie(name, value, days) {
    const d = new Date();
    d.setTime(d.getTime() + days * 24 * 60 * 60 * 1000);
    document.cookie = `${name}=${encodeURIComponent(value)};expires=${d.toUTCString()};path=/;SameSite=Lax`;
  }

  async function saveConsent(prefs, action) {
    const record = {
      necessary: true,
      analytics: Boolean(prefs.analytics),
      preferences: Boolean(prefs.preferences),
      marketing: Boolean(prefs.marketing),
      action,
      timestamp: new Date().toISOString()
    };
    localStorage.setItem(CONSENT_KEY, JSON.stringify(record));
    setCookie(CONSENT_KEY, JSON.stringify({ a: record.analytics ? 1 : 0, p: record.preferences ? 1 : 0, m: record.marketing ? 1 : 0 }), 180);

    try {
      await fetch('/api/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitor_id: getVisitorId(),
          analytics: record.analytics,
          preferences: record.preferences,
          marketing: record.marketing,
          action
        })
      });
    } catch {}

    hideBanner();
    closeModal();
    if (window.PK && window.PK.toast) {
      window.PK.toast('Cookie preferences saved.', 'success');
    }
  }

  function injectUI() {
    if (document.getElementById('pk-cookie-banner')) return;

    const banner = document.createElement('div');
    banner.id = 'pk-cookie-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Cookie Consent Banner');
    banner.className = 'hidden fixed bottom-4 left-4 right-4 md:left-6 md:right-auto md:max-w-xl z-[80] bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 sm:p-6 transition-all duration-300';
    banner.innerHTML = `
      <div class="flex items-start gap-3.5">
        <div class="w-10 h-10 rounded-xl bg-brand-100 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 3a9 9 0 1 0 9 9 4.5 4.5 0 0 1-4.5-4.5A3 3 0 0 1 13.5 4.5 4.5 4.5 0 0 1 12 3Z"/>
            <circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="14" cy="14" r="1" fill="currentColor"/><circle cx="9.5" cy="15.5" r="1" fill="currentColor"/>
          </svg>
        </div>
        <div class="flex-1 min-w-0">
          <h3 class="text-base font-bold text-slate-900 dark:text-white">We value your privacy</h3>
          <p class="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            PK Attendance uses strictly necessary cookies for login sessions &amp; security, plus optional cookies for analytics and personalization. Read our
            <a href="/cookies.html" class="text-brand-600 dark:text-brand-400 underline font-medium">Cookie Policy</a> and
            <a href="/gdpr.html" class="text-brand-600 dark:text-brand-400 underline font-medium">GDPR Hub</a>.
          </p>
          <div class="mt-4 flex flex-wrap gap-2">
            <button id="pk-cookie-accept" class="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white transition btn-shine">Accept All</button>
            <button id="pk-cookie-reject" class="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition">Reject Non-Essential</button>
            <button id="pk-cookie-customize" class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 transition">Manage Preferences</button>
          </div>
        </div>
      </div>
    `;

    const modal = document.createElement('div');
    modal.id = 'pk-cookie-modal';
    modal.className = 'hidden fixed inset-0 z-[85] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
        <div class="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 class="text-lg font-bold text-slate-900 dark:text-white">Cookie &amp; GDPR Preferences</h3>
          <button id="pk-cookie-close" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close">✕</button>
        </div>
        <div class="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
          <label class="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div>
              <p class="text-sm font-semibold text-slate-900 dark:text-white">Strictly Necessary</p>
              <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">Required for authentication, security, and saving this consent choice.</p>
            </div>
            <input type="checkbox" checked disabled class="mt-1 w-5 h-5 accent-brand-600"/>
          </label>
          <label class="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <div>
              <p class="text-sm font-semibold text-slate-900 dark:text-white">Analytics Cookies</p>
              <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">Aggregated performance metrics to help us improve speed and SEO usability.</p>
            </div>
            <input id="pk-pref-analytics" type="checkbox" class="mt-1 w-5 h-5 accent-brand-600"/>
          </label>
          <label class="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <div>
              <p class="text-sm font-semibold text-slate-900 dark:text-white">Functional Preferences</p>
              <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">Remembers your light/dark theme, timezone, and attendance table filters.</p>
            </div>
            <input id="pk-pref-preferences" type="checkbox" class="mt-1 w-5 h-5 accent-brand-600"/>
          </label>
          <label class="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
            <div>
              <p class="text-sm font-semibold text-slate-900 dark:text-white">Marketing Cookies</p>
              <p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">Optional cookies for feature announcements and platform updates.</p>
            </div>
            <input id="pk-pref-marketing" type="checkbox" class="mt-1 w-5 h-5 accent-brand-600"/>
          </label>
        </div>
        <div class="px-6 py-4 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2.5">
          <button id="pk-cookie-save-reject" class="px-4 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition">Reject All</button>
          <button id="pk-cookie-save-custom" class="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">Save Preferences</button>
        </div>
      </div>
    `;

    document.body.appendChild(banner);
    document.body.appendChild(modal);

    document.getElementById('pk-cookie-accept').onclick = () =>
      saveConsent({ analytics: true, preferences: true, marketing: true }, 'accept_all');
    document.getElementById('pk-cookie-reject').onclick = () =>
      saveConsent({ analytics: false, preferences: false, marketing: false }, 'reject_all');
    document.getElementById('pk-cookie-customize').onclick = openModal;
    document.getElementById('pk-cookie-close').onclick = closeModal;
    document.getElementById('pk-cookie-save-reject').onclick = () =>
      saveConsent({ analytics: false, preferences: false, marketing: false }, 'reject_all');
    document.getElementById('pk-cookie-save-custom').onclick = () =>
      saveConsent({
        analytics: document.getElementById('pk-pref-analytics').checked,
        preferences: document.getElementById('pk-pref-preferences').checked,
        marketing: document.getElementById('pk-pref-marketing').checked
      }, 'custom');
  }

  function showBanner() {
    const b = document.getElementById('pk-cookie-banner');
    if (b) b.classList.remove('hidden');
  }
  function hideBanner() {
    const b = document.getElementById('pk-cookie-banner');
    if (b) b.classList.add('hidden');
  }
  function openModal() {
    const current = getConsent() || { analytics: true, preferences: true, marketing: false };
    document.getElementById('pk-pref-analytics').checked = Boolean(current.analytics);
    document.getElementById('pk-pref-preferences').checked = Boolean(current.preferences);
    document.getElementById('pk-pref-marketing').checked = Boolean(current.marketing);
    document.getElementById('pk-cookie-modal').classList.remove('hidden');
  }
  function closeModal() {
    const m = document.getElementById('pk-cookie-modal');
    if (m) m.classList.add('hidden');
  }

  window.PKCookies = {
    openSettings: openModal,
    getConsent
  };

  document.addEventListener('DOMContentLoaded', () => {
    injectUI();
    if (!getConsent()) {
      setTimeout(showBanner, 650);
    }
    document.querySelectorAll('[data-open-cookie-settings]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        openModal();
      });
    });
  });
})();
