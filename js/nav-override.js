/**
 * nav-override.js
 * ----------------
 * Dropbox UI/UX clone — local navigation & dummy auth shim.
 *
 * Steps performed at runtime:
 *  1. Rewrite all anchor hrefs to local .html files (or #).
 *  2. Intercept any form submissions → redirect to home.html.
 *  3. Intercept auth / SSO buttons (Google, Apple, "Continue") → home.html.
 *  4. Silence console errors caused by missing external scripts.
 */

(function () {
  'use strict';

  /* ── 1.  URL → local file mapping ───────────────────────────────────────── */
  // NOTE: The captured pages use root-relative hrefs like /login, /register,
  // /plans, /dropbox, /replay, /enterprise — NOT full dropbox.com URLs.
  // Patterns must match both forms.

  var NAV_MAP = [
    // ── homepage ──────────────────────────────────────────────────────────
    { pattern: /^https?:\/\/(?:www\.)?dropbox\.com\/?$/, local: 'index.html' },
    { pattern: /^\/?$/, local: 'index.html' },

    // ── local pages ────────────────────────────────────────────────────────
    // Dropbox product page
    { pattern: /(?:^|\/)dropbox(?:\/|$|\?)/, local: 'dropbox.html' },

    // Plans / pricing  (also /plans?trigger=... etc.)
    { pattern: /(?:^|\/)plans(?:\/|$|\?)/, local: 'plans.html' },

    // Replay
    { pattern: /(?:^|\/)replay(?:\/|$|\?)/, local: 'replay.html' },

    // Enterprise
    { pattern: /(?:^|\/)enterprise(?:\/|$|\?)/, local: 'enterprise.html' },

    // ── auth flows → home.html ─────────────────────────────────────────────
    // Covers: /login, /register, /account, /l/login, /oauth, /susi,
    //         /sign-in, /sign-up, /logout, /plus, /pro, /refer
    {
      pattern: /(?:^|\/)(?:login|register|account|l\/login|oauth|susi|sign-in|sign-up|logout|plus|pro|refer)(?:\/|$|\?)/i,
      local: 'home.html'
    },

    // Full dropbox.com auth URLs
    {
      pattern: /dropbox\.com\/(?:login|register|account|l\/login|oauth|susi|sign-in|sign-up|logout)/i,
      local: 'home.html'
    },

    // ── everything else external → # ──────────────────────────────────────
    // Any remaining https:// link not yet matched
    { pattern: /^https?:\/\//, local: '#' }
  ];

  function resolveHref(href) {
    if (!href) return null;
    // Leave anchors, javascript: and already-local .html refs alone
    if (href === '#' || href.startsWith('#') || href.startsWith('javascript')) return null;
    if (/^(?:index|home|plans|replay|enterprise|dropbox)\.html/.test(href)) return null;

    for (var i = 0; i < NAV_MAP.length; i++) {
      if (NAV_MAP[i].pattern.test(href)) {
        return NAV_MAP[i].local;
      }
    }
    return null; // leave untouched (mailto:, tel:, etc.)
  }

  /* ── 2.  Rewrite all <a> tags ────────────────────────────────────────────── */
  function rewriteAnchors() {
    var anchors = document.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var original = a.getAttribute('href');
      var local = resolveHref(original);
      if (local !== null) {
        a.setAttribute('href', local);
        // Remove target="_blank" so navigation stays local
        if (a.getAttribute('target') === '_blank') {
          a.removeAttribute('target');
        }
      }
    }
  }

  /* ── 3.  Intercept auth buttons & form submissions ───────────────────────── */
  var AUTH_TEXT_RE = /sign\s*in|sign\s*up|log\s*in|get\s*started|try\s*for\s*free|continue\s*with|continue|create\s*account|start\s*free|free\s*trial/i;
  var AUTH_ATTR_RE = /login|register|susi|sign-in|sign-up|sign_in|sign_up|unav_sign|oauth|google-sign|apple-sign|gsi/i;
  var AUTH_HREF_RE = /(?:^|\/)(?:login|register|sign-in|sign-up|account|oauth|susi|plus|pro|refer)(?:\/|$|\?)/i;

  function isAuthElement(el) {
    var text   = (el.textContent || '').trim();
    var href   = el.getAttribute('href') || '';
    var id     = el.id || '';
    var cls    = el.className || '';
    var track  = (el.getAttribute('data-trackingid') || '') + (el.getAttribute('data-uxa-log') || '');
    return AUTH_TEXT_RE.test(text)  ||
           AUTH_HREF_RE.test(href)  ||
           AUTH_ATTR_RE.test(href)  ||
           AUTH_ATTR_RE.test(id)    ||
           AUTH_ATTR_RE.test(cls)   ||
           AUTH_ATTR_RE.test(track);
  }

  function goHome(e) {
    e.preventDefault();
    e.stopPropagation();
    window.location.href = 'home.html';
  }

  function interceptAuthElements() {
    // Buttons and role="button" elements
    var buttons = document.querySelectorAll('button, [role="button"]');
    for (var i = 0; i < buttons.length; i++) {
      if (isAuthElement(buttons[i])) {
        buttons[i].addEventListener('click', goHome);
      }
    }

    // Anchor tags with auth-looking hrefs or text
    var anchors = document.querySelectorAll('a');
    for (var j = 0; j < anchors.length; j++) {
      var href = anchors[j].getAttribute('href') || '';
      if (AUTH_HREF_RE.test(href) || AUTH_ATTR_RE.test(href) || isAuthElement(anchors[j])) {
        anchors[j].addEventListener('click', goHome);
      }
    }

    // All forms — prevent real submission
    var forms = document.querySelectorAll('form');
    for (var k = 0; k < forms.length; k++) {
      forms[k].addEventListener('submit', goHome);
    }
  }

  /* ── 4.  Silence errors from missing external scripts ───────────────────── */
  window.addEventListener('error', function (e) {
    if (e.target && e.target.src &&
        /dropboxstatic|dropbox\.com|googletagmanager|google-analytics|sentry|reclaim|docsend/i
          .test(e.target.src)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  // Stub globals the removed Edison/Warp bundle would have defined
  window.addEdisonLoadCallback    = window.addEdisonLoadCallback    || function () {};
  window.addStormcrowLoadCallback = window.addStormcrowLoadCallback || function () {};
  window.EDISON_METRICS_JS_EXECUTION_START = window.EDISON_METRICS_JS_EXECUTION_START || 0;

  /* ── Bootstrap ───────────────────────────────────────────────────────────── */
  function init() {
    rewriteAnchors();
    interceptAuthElements();

    // MutationObserver catches any nodes added after initial load
    if (window.MutationObserver) {
      var debounce = null;
      var observer = new MutationObserver(function (mutations) {
        var hasNewNodes = false;
        for (var m = 0; m < mutations.length; m++) {
          if (mutations[m].addedNodes.length) { hasNewNodes = true; break; }
        }
        if (!hasNewNodes) return;
        // Debounce to avoid thrashing during batch DOM updates
        clearTimeout(debounce);
        debounce = setTimeout(function () {
          rewriteAnchors();
          interceptAuthElements();
        }, 50);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
