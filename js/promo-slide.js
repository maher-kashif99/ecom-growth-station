/*
 * Ecom Growth Station - promo slide-in with enlarge-on-click
 * - Small, non-blocking ad card in the bottom-right corner after a delay.
 * - Clicking the card opens the picture BIG in a lightbox (with a button to the offer page).
 *
 * USAGE: add this before </body> on every page you want it on:
 *   <script src="js/promo-slide.js" defer></script>
 */
(function () {
  'use strict';

  // ====== EDIT THIS PART ======
  var PROMO = {
    id: 'walmart-service-nov-2026',          // change this id for each new ad
    image: '/media/photos/walmart_ad1.jpeg',  // path to your ad picture
    alt: 'New Walmart account management service',
    link: 'hire.html',                       // where the button in the big view goes
    buttonText: 'Get this service',          // text of that button ('' = no button)
    openInNewTab: false,
    delaySeconds: 15,                        // wait time before the small card shows
    autoHideSeconds: 0,                      // 0 = stays until closed
    showAgainAfterDays: 3,                   // after closing/clicking, wait this many days
    excludePages: ['admin.html', 'account.html', 'hire.html']
  };
  // ============================

  var STORAGE_KEY = 'egs_promo_' + PROMO.id;

  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function onExcludedPage() {
    var path = location.pathname.split('/').pop() || 'index.html';
    return PROMO.excludePages.indexOf(path) !== -1;
  }

  function recentlyDismissed() {
    var t = parseInt(safeGet(STORAGE_KEY) || '0', 10);
    if (!t) return false;
    return (Date.now() - t) < PROMO.showAgainAfterDays * 86400000;
  }

  function injectStyles() {
    var css = '' +
      /* small card */
      '.egs-promo{position:fixed;right:20px;bottom:20px;width:300px;max-width:calc(100vw - 32px);' +
      'z-index:9990;border-radius:14px;overflow:hidden;background:#0b1220;' +
      'box-shadow:0 10px 30px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.12);' +
      'transform:translateY(24px);opacity:0;pointer-events:none;' +
      'transition:transform .45s ease,opacity .45s ease;}' +
      '.egs-promo.egs-show{transform:translateY(0);opacity:1;pointer-events:auto;}' +
      '.egs-promo-open{display:block;width:100%;padding:0;border:0;background:none;cursor:zoom-in;line-height:0;}' +
      '.egs-promo-open img{width:100%;height:auto;display:block;}' +
      '.egs-promo-close{position:absolute;top:6px;right:6px;width:28px;height:28px;border:0;' +
      'border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:18px;line-height:28px;' +
      'text-align:center;cursor:pointer;padding:0;}' +
      '.egs-promo-close:hover,.egs-promo-close:focus-visible{background:rgba(0,0,0,.85);outline:2px solid #fff;}' +
      '.egs-promo-open:focus-visible{outline:2px solid #fff;outline-offset:-2px;}' +
      /* lightbox */
      '.egs-lb{position:fixed;inset:0;z-index:9995;display:flex;align-items:center;justify-content:center;' +
      'padding:16px;background:rgba(5,8,16,.82);opacity:0;transition:opacity .25s ease;}' +
      '.egs-lb.egs-lb-show{opacity:1;}' +
      '.egs-lb-inner{position:relative;max-width:min(92vw,900px);max-height:92vh;display:flex;' +
      'flex-direction:column;align-items:center;gap:12px;transform:scale(.96);transition:transform .25s ease;}' +
      '.egs-lb.egs-lb-show .egs-lb-inner{transform:scale(1);}' +
      '.egs-lb-img{max-width:100%;max-height:78vh;width:auto;height:auto;border-radius:12px;' +
      'box-shadow:0 16px 50px rgba(0,0,0,.5);display:block;}' +
      '.egs-lb-cta{display:inline-block;padding:12px 26px;border-radius:999px;background:#2f6bff;color:#fff;' +
      'font:600 15px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-decoration:none;}' +
      '.egs-lb-cta:hover,.egs-lb-cta:focus-visible{background:#4a80ff;outline:2px solid #fff;outline-offset:2px;}' +
      '.egs-lb-close{position:absolute;top:-12px;right:-12px;width:36px;height:36px;border:0;border-radius:50%;' +
      'background:#fff;color:#0b1220;font-size:24px;line-height:36px;text-align:center;cursor:pointer;padding:0;' +
      'box-shadow:0 4px 12px rgba(0,0,0,.4);}' +
      '.egs-lb-close:focus-visible{outline:2px solid #2f6bff;outline-offset:2px;}' +
      '@media (max-width:480px){.egs-promo{width:200px;right:12px;bottom:12px;}' +
      '.egs-lb-close{top:6px;right:6px;}}' +
      '@media (prefers-reduced-motion:reduce){.egs-promo,.egs-lb,.egs-lb-inner{transition:opacity .2s linear;transform:none;}}';
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
  }

  function openLightbox(card, returnFocusTo) {
    safeSet(STORAGE_KEY, String(Date.now())); // counts as seen
    card.style.visibility = 'hidden';

    var lb = document.createElement('div');
    lb.className = 'egs-lb';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', PROMO.alt);

    var inner = document.createElement('div');
    inner.className = 'egs-lb-inner';

    var img = document.createElement('img');
    img.className = 'egs-lb-img';
    img.src = PROMO.image;
    img.alt = PROMO.alt;
    inner.appendChild(img);

    if (PROMO.buttonText) {
      var cta = document.createElement('a');
      cta.className = 'egs-lb-cta';
      cta.href = PROMO.link;
      cta.textContent = PROMO.buttonText;
      if (PROMO.openInNewTab) { cta.target = '_blank'; cta.rel = 'noopener'; }
      inner.appendChild(cta);
    }

    var close = document.createElement('button');
    close.className = 'egs-lb-close';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.innerHTML = '&times;';
    inner.appendChild(close);

    lb.appendChild(inner);
    document.body.appendChild(lb);

    var prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function closeLb() {
      document.removeEventListener('keydown', onKey, true);
      lb.classList.remove('egs-lb-show');
      document.body.style.overflow = prevOverflow;
      setTimeout(function () {
        if (lb.parentNode) lb.parentNode.removeChild(lb);
        if (card.parentNode) card.parentNode.removeChild(card); // remove the small card too
      }, 280);
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); closeLb(); }
      if (e.key === 'Tab') {
        // keep focus inside the dialog
        var f = lb.querySelectorAll('a,button');
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }

    close.addEventListener('click', closeLb);
    lb.addEventListener('click', function (e) { if (e.target === lb) closeLb(); }); // click outside image
    document.addEventListener('keydown', onKey, true);

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        lb.classList.add('egs-lb-show');
        close.focus();
      });
    });
  }

  function buildPromo() {
    var box = document.createElement('aside');
    box.className = 'egs-promo';
    box.setAttribute('role', 'complementary');
    box.setAttribute('aria-label', 'Promotion');

    var open = document.createElement('button');
    open.className = 'egs-promo-open';
    open.type = 'button';
    open.setAttribute('aria-label', 'View larger: ' + PROMO.alt);

    var img = document.createElement('img');
    img.src = PROMO.image;
    img.alt = PROMO.alt;
    open.appendChild(img);

    var close = document.createElement('button');
    close.className = 'egs-promo-close';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close promotion');
    close.innerHTML = '&times;';

    box.appendChild(open);
    box.appendChild(close);

    function hide(remember) {
      box.classList.remove('egs-show');
      if (remember) safeSet(STORAGE_KEY, String(Date.now()));
      setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 600);
    }

    open.addEventListener('click', function () { openLightbox(box, open); });
    close.addEventListener('click', function () { hide(true); });

    document.body.appendChild(box);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { box.classList.add('egs-show'); });
    });

    if (PROMO.autoHideSeconds > 0) {
      setTimeout(function () {
        // don't remove the card if the big view is open
        if (box.style.visibility !== 'hidden') hide(false);
      }, PROMO.autoHideSeconds * 1000);
    }
  }

  function start() {
    if (onExcludedPage() || recentlyDismissed()) return;
    var pre = new Image();
    pre.onload = function () {
      setTimeout(function () {
        if (document.hidden) {
          document.addEventListener('visibilitychange', function once() {
            if (!document.hidden) {
              document.removeEventListener('visibilitychange', once);
              injectStyles();
              buildPromo();
            }
          });
        } else {
          injectStyles();
          buildPromo();
        }
      }, PROMO.delaySeconds * 1000);
    };
    pre.src = PROMO.image; // if the image is missing, nothing is shown
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();