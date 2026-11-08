/* Ecom Growth Station - local preview links
 * Production uses clean URLs (Cloudflare Pages, Vercel, Apache, Nginx).
 * Many local static servers do not map /virtual-assistant to
 * virtual-assistant.html, so links fail with "Cannot GET /virtual-assistant".
 * On local/private hosts only, rewrite internal page links to explicit .html
 * files. The deployed site is never changed by this file.
 */
(function () {
  'use strict';

  var host = window.location.hostname;
  var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' ||
    host === '[::1]' || /\.local$/i.test(host) ||
    /^10\./.test(host) || /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host);

  if (!isLocal || window.location.protocol === 'file:') return;

  function localHref(href) {
    if (!href) return null;
    var value = String(href).replace(/^\s+|\s+$/g, '');
    if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return null;

    var url;
    try { url = new URL(value, window.location.href); } catch (e) { return null; }
    if (url.origin !== window.location.origin) return null;

    var path = url.pathname;
    // Leave the home page, folders and real files (including .html) alone.
    if (/\.html?$/i.test(path) || /\/$/.test(path)) return null;
    if (path.indexOf('.', path.lastIndexOf('/') + 1) !== -1) return null;

    return path + '.html' + url.search + url.hash;
  }

  function rewrite(scope) {
    var anchors = (scope || document).querySelectorAll('a[href]');
    Array.prototype.forEach.call(anchors, function (a) {
      var fixed = localHref(a.getAttribute('href'));
      if (fixed) a.setAttribute('href', fixed);
    });
  }

  function start() {
    rewrite(document);

    // Catch links added after load and any link whose href was not rewritten.
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      var fixed = localHref(a.getAttribute('href'));
      if (!fixed) return;
      e.preventDefault();
      window.location.assign(fixed);
    }, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
