/* PK Attendance — Interactive Blog Media (3D Hover Tilt + Sheen + Click-to-Zoom Lightbox) */
(function () {
  'use strict';

  function createLightbox() {
    if (document.getElementById('pk-lightbox')) return;
    const lb = document.createElement('div');
    lb.id = 'pk-lightbox';
    lb.className = 'hidden fixed inset-0 z-[95] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-8 opacity-0 transition-opacity duration-200';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'Enlarged blog image viewer');
    lb.innerHTML = `
      <button id="pk-lb-close" type="button" aria-label="Close image viewer" class="absolute top-4 right-4 sm:top-6 sm:right-6 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white text-xl flex items-center justify-center transition">✕</button>
      <figure class="max-w-6xl w-full flex flex-col items-center gap-3">
        <img id="pk-lb-img" src="" alt="" class="max-h-[82vh] w-auto rounded-2xl shadow-2xl border border-white/15 transform scale-95 transition-transform duration-300"/>
        <figcaption id="pk-lb-cap" class="text-xs sm:text-sm text-slate-300 text-center max-w-2xl"></figcaption>
      </figure>
    `;
    document.body.appendChild(lb);

    const close = () => {
      lb.classList.add('opacity-0');
      document.getElementById('pk-lb-img').classList.add('scale-95');
      setTimeout(() => lb.classList.add('hidden'), 200);
    };

    document.getElementById('pk-lb-close').onclick = close;
    lb.addEventListener('click', (e) => {
      if (e.target === lb) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !lb.classList.contains('hidden')) close();
    });
  }

  function openLightbox(src, alt, caption) {
    createLightbox();
    const lb = document.getElementById('pk-lightbox');
    const img = document.getElementById('pk-lb-img');
    const cap = document.getElementById('pk-lb-cap');
    img.src = src;
    img.alt = alt || 'Blog visual';
    cap.textContent = caption || alt || '';
    lb.classList.remove('hidden');
    requestAnimationFrame(() => {
      lb.classList.remove('opacity-0');
      img.classList.remove('scale-95');
    });
  }

  function enhanceFigures() {
    document.querySelectorAll('[data-blog-figure]').forEach((fig) => {
      const img = fig.querySelector('img');
      if (!img) return;
      const capEl = fig.querySelector('figcaption');
      const caption = capEl ? capEl.textContent.trim() : img.alt;

      // Subtle 3D interactive parallax tilt on hover
      fig.addEventListener('mousemove', (e) => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const r = fig.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        img.style.transform = `perspective(900px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg) scale(1.03)`;
      });
      fig.addEventListener('mouseleave', () => {
        img.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg) scale(1)';
      });

      // Click to zoom lightbox
      fig.addEventListener('click', () => openLightbox(img.src, img.alt, caption));
      fig.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox(img.src, img.alt, caption);
        }
      });
    });
  }

  window.PKBlogMedia = { openLightbox, enhanceFigures };
  document.addEventListener('DOMContentLoaded', enhanceFigures);
})();
